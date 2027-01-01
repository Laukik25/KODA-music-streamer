package koda.mobile

import android.app.Activity
import android.app.KeyguardManager
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.media.AudioDeviceInfo
import android.media.AudioManager
import android.net.ConnectivityManager
import android.os.BatteryManager
import android.os.Build
import android.os.CancellationSignal
import android.os.SystemClock
import android.speech.RecognizerIntent
import android.view.WindowManager
import com.facebook.drawee.backends.pipeline.Fresco
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.*
import com.facebook.react.uimanager.ViewManager
import java.io.ByteArrayOutputStream
import java.util.concurrent.Executors

class KodaPackage : ReactPackage {
    override fun createNativeModules(context: ReactApplicationContext): List<NativeModule> = listOf(KodaTools(context))
    override fun createViewManagers(context: ReactApplicationContext): List<ViewManager<*, *>> = emptyList()
}

@androidx.media3.common.util.UnstableApi
class KodaTools(private val ctx: ReactApplicationContext) : ReactContextBaseJavaModule(ctx), SensorEventListener, LifecycleEventListener {
    override fun getName() = "KodaTools"
    private val io = Executors.newSingleThreadExecutor()
    private val motion = ctx.getSystemService(SensorManager::class.java)
    private var shakeEnabled = false
    private var lastShake = 0L
    private var peak = 0L
    private var pending: Promise? = null
    private var data: String? = null
    private var cancellation: CancellationSignal? = null

    private val results = object : BaseActivityEventListener() {
        override fun onActivityResult(activity: Activity, requestCode: Int, resultCode: Int, result: Intent?) {
            if (requestCode !in 4210..4214) return
            val callback = pending ?: return
            val body = data
            pending = null
            data = null
            if (resultCode != Activity.RESULT_OK) return callback.resolve(null)
            if (requestCode == 4212) return callback.resolve(result?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)?.firstOrNull())
            if (requestCode == 4213) return callback.resolve(true)
            val uri = result?.data ?: return callback.resolve(null)
            if (uri.scheme != "content") return callback.reject("FILE", "Use the system document picker")
            io.execute {
                try {
                    val resolver = ctx.contentResolver
                    if (requestCode == 4214) {
                        val files = Arguments.createArray()
                        requireNotNull(resolver.openInputStream(uri)).use { input ->
                            SpotifyFiles.read(input, ctx.cacheDir) { name, body ->
                                files.pushMap(Arguments.createMap().apply {
                                    putString("name", name)
                                    putString("body", body)
                                })
                            }
                        }
                        callback.resolve(files)
                    } else if (requestCode == 4210 && body != null) {
                        requireNotNull(resolver.openOutputStream(uri, "wt")).use { it.write(body.toByteArray()) }
                        callback.resolve(true)
                    } else {
                        val bytes = ByteArrayOutputStream()
                        requireNotNull(resolver.openInputStream(uri)).use { input ->
                            val buffer = ByteArray(8192)
                            while (true) {
                                val n = input.read(buffer)
                                if (n <= 0) break
                                require(bytes.size() + n <= 8 * 1024 * 1024)
                                bytes.write(buffer, 0, n)
                            }
                        }
                        callback.resolve(bytes.toString("UTF-8"))
                    }
                } catch (e: Exception) { callback.reject("FILE", "Could not read or write the backup") }
            }
        }
    }

    init {
        ctx.addActivityEventListener(results)
        ctx.addLifecycleEventListener(this)
    }

    private fun launch(intent: Intent, code: Int, promise: Promise, body: String? = null) {
        ctx.runOnUiQueueThread {
            val a = ctx.currentActivity
            if (pending != null || a == null) promise.reject("BUSY", "No activity available")
            else try {
                pending = promise
                data = body
                a.startActivityForResult(intent, code)
            } catch (e: Exception) {
                pending = null
                data = null
                promise.reject("UNAVAILABLE", "No app to handle this action")
            }
        }
    }

    @ReactMethod fun exportLibrary(body: String, promise: Promise) = launch(
        Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
            .setType("application/json").putExtra(Intent.EXTRA_TITLE, "KODA-library.json"), 4210, promise, body)
    @ReactMethod fun pickSpotify(promise: Promise) = launch(
        Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*"), 4214, promise)
    @ReactMethod fun importLibrary(promise: Promise) = launch(
        Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*"), 4211, promise)
    @ReactMethod fun hum(promise: Promise) {
        ctx.runOnUiQueueThread {
            val activity = ctx.currentActivity
            if (activity == null) { promise.resolve(false); return@runOnUiQueueThread }
            for (action in listOf("com.google.android.googlequicksearchbox.MUSIC_SEARCH", "com.google.android.apps.search.soundsearch.SHORTCUT")) {
                try {
                    activity.startActivity(Intent(action).setPackage("com.google.android.googlequicksearchbox"))
                    promise.resolve(true)
                    return@runOnUiQueueThread
                } catch (_: android.content.ActivityNotFoundException) {
                } catch (_: SecurityException) {}
            }
            promise.resolve(false)
        }
    }

    @ReactMethod fun releaseNotice(title: String, message: String, promise: Promise) {
        try {
            val manager = ctx.getSystemService(android.app.NotificationManager::class.java)
            val channel = "artist_releases"
            if (Build.VERSION.SDK_INT >= 26) {
                manager.createNotificationChannel(android.app.NotificationChannel(channel, "New releases", android.app.NotificationManager.IMPORTANCE_DEFAULT))
            }
            val launch = ctx.packageManager.getLaunchIntentForPackage(ctx.packageName)
            val builder = androidx.core.app.NotificationCompat.Builder(ctx, channel)
                .setSmallIcon(ctx.resources.getIdentifier("koda_play", "drawable", ctx.packageName))
                .setContentTitle(title).setContentText(message)
                .setStyle(androidx.core.app.NotificationCompat.BigTextStyle().bigText(message))
                .setVisibility(androidx.core.app.NotificationCompat.VISIBILITY_PRIVATE)
                .setAutoCancel(true)
            if (launch != null) builder.setContentIntent(android.app.PendingIntent.getActivity(ctx, 726, launch,
                android.app.PendingIntent.FLAG_IMMUTABLE or android.app.PendingIntent.FLAG_UPDATE_CURRENT))
            manager.notify(726, builder.build())
            promise.resolve(true)
        } catch (_: Exception) { promise.resolve(false) }
    }

    @ReactMethod fun listen(promise: Promise) = launch(Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
        .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
        .putExtra(RecognizerIntent.EXTRA_PROMPT, "Play, pause, next, previous or search"), 4212, promise)

    @ReactMethod fun authenticate(promise: Promise) {
        val keyguard = ctx.getSystemService(KeyguardManager::class.java)
        if (keyguard?.isDeviceSecure != true) return promise.reject("LOCK", "Set a device lock first")
        if (Build.VERSION.SDK_INT < 30) {
            val intent = keyguard.createConfirmDeviceCredentialIntent("Unlock KODA", null)
                ?: return promise.reject("LOCK", "Device authentication unavailable")
            return launch(intent, 4213, promise)
        }
        ctx.runOnUiQueueThread {
            val activity = ctx.currentActivity
            if (activity == null || cancellation != null) promise.resolve(false)
            else try {
                val signal = CancellationSignal()
                cancellation = signal
                val prompt = android.hardware.biometrics.BiometricPrompt.Builder(activity)
                    .setTitle("Unlock KODA")
                    .setAllowedAuthenticators(android.hardware.biometrics.BiometricManager.Authenticators.BIOMETRIC_STRONG or
                        android.hardware.biometrics.BiometricManager.Authenticators.DEVICE_CREDENTIAL).build()
                prompt.authenticate(signal, activity.mainExecutor, object : android.hardware.biometrics.BiometricPrompt.AuthenticationCallback() {
                    override fun onAuthenticationSucceeded(result: android.hardware.biometrics.BiometricPrompt.AuthenticationResult) {
                        cancellation = null
                        promise.resolve(true)
                    }
                    override fun onAuthenticationError(code: Int, message: CharSequence) {
                        cancellation = null
                        promise.resolve(false)
                    }
                })
            } catch (e: Exception) { cancellation = null; promise.reject("LOCK", "Authentication unavailable") }
        }
    }

    @ReactMethod fun mode(shake: Boolean, hide: Boolean, secure: Boolean) {
        ctx.runOnUiQueueThread {
            KodaWidget.hideTitle = hide || secure
            KodaWidget.refresh(ctx)
            val flag = WindowManager.LayoutParams.FLAG_SECURE
            if (secure) ctx.currentActivity?.window?.addFlags(flag) else ctx.currentActivity?.window?.clearFlags(flag)
            shakeEnabled = shake
            if (shake && ctx.lifecycleState == com.facebook.react.common.LifecycleState.RESUMED) onHostResume()
            else onHostPause()
        }
    }

    @ReactMethod fun sound(gains: ReadableArray, normalize: Boolean, fade: Int, bitrate: Int) {
        val bands = FloatArray(10) { gains.getDouble(it).toFloat().coerceIn(-12f, 12f) }
        ctx.runOnUiQueueThread { KodaAudio.setProfile(bands, normalize, fade, bitrate) }
    }

    @ReactMethod fun loop(id: String, start: Double, end: Double) {
        ctx.runOnUiQueueThread { KodaAudio.loop(id, start, end) }
    }

    @ReactMethod fun cache(clear: Boolean, promise: Promise) {
        io.execute {
            try {
                val pipeline = Fresco.getImagePipeline()
                if (clear) pipeline.clearCaches()
                val size = pipeline.usedDiskCacheSize
                promise.resolve(size.coerceAtLeast(0L).toDouble())
            } catch (e: Exception) { promise.reject("CACHE", "Artwork cache unavailable") }
        }
    }

    @ReactMethod fun shortcut(color: String, promise: Promise) {
        if (Build.VERSION.SDK_INT < 26) return promise.resolve(false)
        ctx.runOnUiQueueThread {
            try {
                val manager = ctx.getSystemService(android.content.pm.ShortcutManager::class.java)
                val launch = ctx.packageManager.getLaunchIntentForPackage(ctx.packageName)
                if (manager?.isRequestPinShortcutSupported != true || launch == null) promise.resolve(false)
                else {
                    val image = android.graphics.Bitmap.createBitmap(192,192,android.graphics.Bitmap.Config.ARGB_8888)
                    val canvas = android.graphics.Canvas(image)
                    canvas.drawColor(android.graphics.Color.BLACK)
                    val pen = android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG)
                    pen.color = android.graphics.Color.parseColor(color)
                    pen.textSize = 105f
                    pen.isFakeBoldText = true
                    canvas.drawText("K", 51f, 131f, pen)
                    canvas.drawCircle(136f, 125f, 7f, pen)
                    val shortcut = android.content.pm.ShortcutInfo.Builder(ctx, "koda-" + color.drop(1))
                        .setShortLabel("KODA").setIcon(android.graphics.drawable.Icon.createWithAdaptiveBitmap(image))
                        .setIntent(launch).build()
                    promise.resolve(manager.requestPinShortcut(shortcut, null))
                }
            } catch (_: Exception) { promise.resolve(false) }
        }
    }

    @ReactMethod fun state(promise: Promise) {
        val out = Arguments.createMap()
        val audio = ctx.getSystemService(AudioManager::class.java)
        val devices = audio?.getDevices(AudioManager.GET_DEVICES_OUTPUTS)?.map { it.type }.orEmpty()
        val route = when {
            devices.any { it == AudioDeviceInfo.TYPE_BLUETOOTH_A2DP || it == 26 || it == 27 } -> "Bluetooth"
            devices.any { it == 3 || it == 4 || it == 22 || it == 11 } -> "Wired"
            else -> "Speaker"
        }
        val battery = ctx.registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
        val net = ctx.getSystemService(ConnectivityManager::class.java)
        val caps = net?.getNetworkCapabilities(net.activeNetwork)
        out.putBoolean("online", caps?.hasCapability(android.net.NetworkCapabilities.NET_CAPABILITY_VALIDATED) == true)
        out.putBoolean("metered", net?.isActiveNetworkMetered ?: true)
        out.putString("route", route)
        out.putInt("battery", battery?.getIntExtra(BatteryManager.EXTRA_LEVEL, -1) ?: -1)
        out.putString("sound", KodaAudio.status)
        val request = KodaTile.requestedAt
        out.putBoolean("favourites", request > 0 && SystemClock.elapsedRealtime() - request < 20000)
        if (request > 0) KodaTile.requestedAt = 0L
        promise.resolve(out)
    }

    override fun onHostPause() { motion?.unregisterListener(this) }
    override fun onHostDestroy() { onHostPause() }
    override fun onHostResume() {
        if (shakeEnabled) motion?.registerListener(this, motion.getDefaultSensor(Sensor.TYPE_ACCELEROMETER), SensorManager.SENSOR_DELAY_NORMAL)
    }
    override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) {}
    override fun onSensorChanged(event: SensorEvent) {
        val v = event.values
        val now = SystemClock.elapsedRealtime()
        if (v[0]*v[0]+v[1]*v[1]+v[2]*v[2] < 550 || now - lastShake < 1800) return
        if (now - peak in 100..600) {
            lastShake = now
            ctx.getJSModule(com.facebook.react.modules.core.DeviceEventManagerModule.RCTDeviceEventEmitter::class.java).emit("kodaShake", null)
        }
        peak = now
    }
    override fun invalidate() {
        cancellation?.cancel()
        onHostPause()
        ctx.removeActivityEventListener(results)
        ctx.removeLifecycleEventListener(this)
        io.shutdown()
        super.invalidate()
    }
}
