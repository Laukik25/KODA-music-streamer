package koda.mobile

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Build
import android.service.quicksettings.TileService
import android.widget.RemoteViews

@androidx.media3.common.util.UnstableApi
class KodaWidget : AppWidgetProvider() {
    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) = refresh(context)

    override fun onReceive(context: Context, intent: Intent) {
        val p = KodaAudio.player
        when (intent.action) {
            "koda.prev" -> p?.seekToPrevious()
            "koda.toggle" -> if (p?.playWhenReady == true) p.pause() else p?.play()
            "koda.next" -> p?.seekToNext()
            else -> super.onReceive(context, intent)
        }
        refresh(context)
    }

    companion object {
        var hideTitle = false
        fun refresh(context: Context) {
            val manager = AppWidgetManager.getInstance(context) ?: return
            val widget = ComponentName(context, KodaWidget::class.java)
            if (manager.getAppWidgetIds(widget).isEmpty()) return
            val launcher = context.packageManager.getLaunchIntentForPackage(context.packageName) ?: return
            val flags = PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
            val open = PendingIntent.getActivity(context, 0, launcher, flags)
            fun id(name: String, kind: String = "id") = context.resources.getIdentifier("koda_" + name, kind, context.packageName)
            val views = RemoteViews(context.packageName, id("widget", "layout"))
            val p = KodaAudio.player
            val ready = p?.currentMediaItem != null
            views.setTextViewText(id("title"), if (hideTitle) "KODA" else p?.mediaMetadata?.title ?: "Open KODA")
            views.setOnClickPendingIntent(id("title"), open)
            views.setImageViewResource(id("toggle"), if (p?.playWhenReady == true) android.R.drawable.ic_media_pause else android.R.drawable.ic_media_play)
            listOf("prev", "toggle", "next").forEach { name ->
                val action = Intent(context, KodaWidget::class.java).setAction("koda." + name)
                views.setOnClickPendingIntent(id(name), if (ready) PendingIntent.getBroadcast(context, id(name), action, flags) else open)
            }
            manager.updateAppWidget(widget, views)
        }
    }
}

class KodaTile : TileService() {
    companion object { @Volatile var requestedAt = 0L }
    override fun onClick() {
        val launch = packageManager.getLaunchIntentForPackage(packageName) ?: return
        launch.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP)
        requestedAt = android.os.SystemClock.elapsedRealtime()
        if (Build.VERSION.SDK_INT >= 34) {
            startActivityAndCollapse(PendingIntent.getActivity(this, 10, launch, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT))
        } else {
            @Suppress("DEPRECATION")
            startActivityAndCollapse(launch)
        }
    }
}
