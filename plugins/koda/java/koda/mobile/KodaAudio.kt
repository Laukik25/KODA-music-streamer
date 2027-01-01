package koda.mobile

import android.content.Context
import android.media.audiofx.DynamicsProcessing
import android.os.Build
import android.os.Handler
import android.os.Looper
import androidx.media3.common.Player
import androidx.media3.common.MediaItem
import androidx.media3.exoplayer.ExoPlayer
import kotlin.math.max

// All player and effect calls are serialized on the Media3 application thread.
@androidx.media3.common.util.UnstableApi
object KodaAudio : Player.Listener {
    var player: ExoPlayer? = null
        private set
    private lateinit var app: Context
    private val handler = Handler(Looper.getMainLooper())
    private var bands = FloatArray(10)
    private var leveling = false
    private var overlap = 0L
    private var maxBitrate = Int.MAX_VALUE
    private var effects: android.media.audiofx.AudioEffect? = null
    var status = "Start playback to check audio effects"
    private var loopStart = 0L
    private var loopEnd = 0L
    private var loopId = ""
    private var preview: ExoPlayer? = null
    private var initialVolume = 1f
    private var attempted = false

    fun attach(context: Context, value: Any?) {
        app = context.applicationContext
        player?.removeListener(this)
        resetMix()
        effects?.release()
        effects = null
        player = value as? ExoPlayer
        player?.addListener(this)
        configure()
        KodaWidget.refresh(app)
    }

    fun setProfile(gains: FloatArray, normalize: Boolean, seconds: Int, bitrate: Int) {
        if (overlap != seconds * 1000L) resetMix()
        overlap = seconds.coerceIn(0, 8) * 1000L
        maxBitrate = if (bitrate == 0) Int.MAX_VALUE else bitrate * 1000
        bands = gains
        leveling = normalize
        configure()
    }

    private fun configure() {
        val p = player ?: return
        p.trackSelectionParameters = p.trackSelectionParameters.buildUpon()
            .setMaxAudioBitrate(maxBitrate).build()
        applyEffects(p.audioSessionId)
        schedule()
    }

    override fun onAudioSessionIdChanged(audioSessionId: Int) = applyEffects(audioSessionId)

    private fun applyEffects(session: Int) {
        effects?.release()
        effects = null
        status = when {
            session <= 0 -> "Start playback to check audio effects"
            !leveling && bands.all { it == 0f } -> "Original sound"
            Build.VERSION.SDK_INT < 28 -> "Equalizer requires Android 9 or later"
            else -> try {
                val config = DynamicsProcessing.Config.Builder(0, 2, true, 10, leveling, if (leveling) 1 else 0,
                    false, 0, true).setInputGainAllChannelsTo(-max(0f, bands.maxOrNull() ?: 0f)).build()
                val fx = DynamicsProcessing(0, session, config)
                effects = fx
                val cutoffs = intArrayOf(44, 88, 177, 354, 707, 1414, 2828, 5657, 11314, 20000)
                for (i in 0..9) fx.setPreEqBandAllChannelsTo(i,
                    DynamicsProcessing.EqBand(true, cutoffs[i].toFloat(), bands[i].coerceIn(-12f, 12f)))
                // Gentle wideband compression for peaks, never measure or record microphone audio.
                if (leveling) {
                    val band = fx.getMbcBandByChannelIndex(0, 0)
                    band.setThreshold(-16f)
                    band.setRatio(2.5f)
                    band.setAttackTime(15f)
                    band.setReleaseTime(220f)
                    band.setPostGain(3f)
                    fx.setMbcBandAllChannelsTo(0, band)
                }
                fx.enabled = true
                if (fx.enabled) "Active on this output" else "Effects unavailable on this output"
            } catch (_: Exception) {
                effects?.release()
                effects = null
                "Effects unavailable on this output"
            }
        }
    }

    fun loop(id: String, a: Double, b: Double) {
        loopId = id
        loopStart = (a * 1000).toLong().coerceAtLeast(0)
        loopEnd = if (b - a >= 0.5) (b * 1000).toLong() else 0
        resetMix()
        schedule()
    }

    private fun resetMix() {
        if (preview != null) {
            preview?.release()
            player?.volume = initialVolume
            preview = null
        }
    }

    private fun schedule() {
        handler.removeCallbacks(tick)
        if (player?.isPlaying == true && (loopEnd > 0 || overlap > 0)) handler.postDelayed(tick, 100)
    }

    private val tick = object : Runnable {
        override fun run() {
            val p = player ?: return
            if (!p.isPlaying) return
            if (loopEnd > 0 && loopId == p.currentMediaItem?.mediaId) {
                if (p.currentPosition >= loopEnd) p.seekTo(loopStart)
            } else if (overlap > 0) {
                try { mix(p) } catch (_: Exception) { resetMix() }
            }
            if (loopEnd > 0 || overlap > 0) {
                val nearEnd = p.duration - p.currentPosition < overlap + 4000
                handler.postDelayed(this, if (loopEnd > 0 || nearEnd) 60 else 1000)
            }
        }
    }

    // Only the original session owns audio focus and transport controls.
    private fun mix(p: ExoPlayer) {
        val remaining = p.duration - p.currentPosition
        val index = p.nextMediaItemIndex
        if (index < 0 || p.isCurrentMediaItemLive || p.repeatMode == Player.REPEAT_MODE_ONE ||
            p.duration < overlap * 2 || remaining !in 1..(overlap + 3500)) {
            resetMix()
            return
        }
        val next = p.getMediaItemAt(index)
        if (next.mediaId == p.currentMediaItem?.mediaId) return
        if (preview != null && preview?.currentMediaItem?.mediaId != next.mediaId) resetMix()
        if (preview == null && !attempted) {
            attempted = true
            initialVolume = p.volume
            val q = ExoPlayer.Builder(app).build()
            preview = q
            q.setAudioAttributes(p.audioAttributes, false)
            q.trackSelectionParameters = p.trackSelectionParameters
            q.playbackParameters = p.playbackParameters
            q.volume = 0f
            q.setMediaItem(next)
            q.prepare()
        }
        val q = preview ?: return
        if (q.playerError != null || q.playbackState == Player.STATE_ENDED) return resetMix()
        if (remaining <= overlap && q.playbackState == Player.STATE_READY) {
            if (!q.playWhenReady) q.play()
            val ratio = (q.currentPosition.toFloat() / (remaining + q.currentPosition).coerceAtLeast(1)).coerceIn(0f, 1f)
            q.volume = initialVolume * ratio
            p.volume = initialVolume * (1f - ratio)
        } else if (q.playWhenReady) resetMix()
    }

    override fun onMediaItemTransition(item: MediaItem?, reason: Int) {
        val q = preview
        val played = if (reason == Player.MEDIA_ITEM_TRANSITION_REASON_AUTO && q != null &&
            q.currentMediaItem?.mediaId == item?.mediaId) q.currentPosition else 0L
        resetMix()
        attempted = false
        if (played > 0) player?.seekTo(played)
        if (loopId != item?.mediaId) loopEnd = 0
        schedule()
        KodaWidget.refresh(app)
    }

    override fun onPositionDiscontinuity(old: Player.PositionInfo, new: Player.PositionInfo, reason: Int) {
        if (reason == Player.DISCONTINUITY_REASON_SEEK) {
            resetMix()
            attempted = false
        }
    }

    override fun onIsPlayingChanged(isPlaying: Boolean) {
        if (!isPlaying) resetMix()
        schedule()
        KodaWidget.refresh(app)
    }
}
