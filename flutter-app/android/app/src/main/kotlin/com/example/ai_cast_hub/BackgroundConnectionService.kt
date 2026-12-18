package com.example.ai_cast_hub

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.net.wifi.WifiManager
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.util.Log
import androidx.core.app.NotificationCompat

class BackgroundConnectionService : Service() {
    private val TAG = "BackgroundConnectionService"
    private var wakeLock: PowerManager.WakeLock? = null
    private var wifiLock: WifiManager.WifiLock? = null
    private val CHANNEL_ID = "ai_cast_hub_connection"
    private val NOTIFICATION_ID = 1001
    private val mainHandler = Handler(Looper.getMainLooper())

    /** WakeLock 有效期 30 分钟，到期前自动续期（避免 10 小时固定上限后后台静默断连） */
    private val wakeLockRenewRunnable = object : Runnable {
        override fun run() {
            acquireWakeLock()
            mainHandler.postDelayed(this, WAKE_LOCK_RENEW_INTERVAL_MS)
        }
    }

    companion object {
        private const val WAKE_LOCK_TIMEOUT_MS = 30 * 60 * 1000L
        private const val WAKE_LOCK_RENEW_INTERVAL_MS = 25 * 60 * 1000L
    }

    override fun onCreate() {
        super.onCreate()
        createNotificationChannel()
        acquireWakeLock()
        acquireWifiLock()
        mainHandler.removeCallbacks(wakeLockRenewRunnable)
        mainHandler.postDelayed(wakeLockRenewRunnable, WAKE_LOCK_RENEW_INTERVAL_MS)
        // 周期唤醒：Doze 下也能让 WebSocket 主动重连，确保熄屏后仍能收呼叫响铃/定位
        KeepAliveReceiver.schedule(this)
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val title = if (intent?.action == "UPDATE_NOTIFICATION") {
            intent.getStringExtra("title") ?: "AI Cast Hub"
        } else {
            "AI Cast Hub"
        }
        val content = if (intent?.action == "UPDATE_NOTIFICATION") {
            intent.getStringExtra("content") ?: "保持连接中..."
        } else {
            "保持连接中..."
        }

        val notification = buildNotification(title, content)
        // Android 14+ (API 34+) 要求 startForeground 必须指定 foregroundServiceType
        // 无论什么 action，只要是通过 startForegroundService 启动的，都必须调用 startForeground。
        // Android 12+ 后台启动前台服务可能抛 ForegroundServiceStartNotAllowedException，需兜底避免崩溃。
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
            } else {
                startForeground(NOTIFICATION_ID, notification)
            }
        } catch (e: Exception) {
            Log.e(TAG, "startForeground 失败，停止服务: ${e.message}")
            stopSelf()
            return START_NOT_STICKY
        }
        // 若 WakeLock 因系统回收/超时丢失则补申请
        acquireWakeLock()
        return START_STICKY
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onDestroy() {
        super.onDestroy()
        mainHandler.removeCallbacks(wakeLockRenewRunnable)
        KeepAliveReceiver.cancel(this)
        releaseWakeLock()
        releaseWifiLock()
    }

    override fun onTaskRemoved(rootIntent: Intent?) {
        Log.i(TAG, "BackgroundConnectionService onTaskRemoved，释放 WakeLock")
        releaseWakeLock()
        releaseWifiLock()
        stopSelf()
    }

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                CHANNEL_ID,
                "后台连接保持",
                NotificationManager.IMPORTANCE_LOW
            ).apply {
                description = "保持与 PC 端的连接"
                setShowBadge(false)
            }
            val manager = getSystemService(NotificationManager::class.java)
            manager.createNotificationChannel(channel)
        }
    }

    private fun buildNotification(title: String, content: String): Notification {
        val intent = packageManager.getLaunchIntentForPackage(packageName)
        val pendingIntent = PendingIntent.getActivity(
            this,
            0,
            intent,
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )

        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle(title)
            .setContentText(content)
            .setSmallIcon(android.R.drawable.ic_dialog_info)
            .setContentIntent(pendingIntent)
            .setOngoing(true)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .build()
    }

    private fun acquireWakeLock() {
        try {
            if (wakeLock?.isHeld == true) return
            val powerManager = getSystemService(Context.POWER_SERVICE) as PowerManager
            wakeLock = powerManager.newWakeLock(
                PowerManager.PARTIAL_WAKE_LOCK,
                "AIContainerHub::BackgroundConnection"
            ).apply {
                setReferenceCounted(false)
                acquire(WAKE_LOCK_TIMEOUT_MS)
            }
        } catch (e: Exception) {
            Log.w(TAG, "获取 WakeLock 失败: ${e.message}")
        }
    }

    private fun releaseWakeLock() {
        wakeLock?.let {
            if (it.isHeld) {
                it.release()
            }
        }
        wakeLock = null
    }

    /**
     * 持有一个高优先级 WifiLock，防止系统在网络空闲/熄屏后把 WiFi 切到低功耗或断开，
     * 从而保住后台 WebSocket 的长连接（Doze 下网络会被限制，前台服务 + WakeLock 只能保 CPU，
     * WifiLock 进一步降低网络被掐断的概率；彻底规避仍需电池优化白名单）。
     */
    private fun acquireWifiLock() {
        try {
            val wifiManager =
                applicationContext.getSystemService(Context.WIFI_SERVICE) as WifiManager
            wifiLock = wifiManager.createWifiLock(
                WifiManager.WIFI_MODE_FULL_HIGH_PERF,
                "AIContainerHub::BackgroundConnection",
            ).apply { acquire() }
        } catch (e: Exception) {
            Log.w(TAG, "获取 WifiLock 失败（不影响连接）: ${e.message}")
        }
    }

    private fun releaseWifiLock() {
        try {
            wifiLock?.let {
                if (it.isHeld) {
                    it.release()
                }
            }
        } catch (_: Exception) {
        }
        wifiLock = null
    }

    fun updateNotification(title: String, content: String) {
        val notification = buildNotification(title, content)
        val manager = getSystemService(NotificationManager::class.java)
        manager.notify(NOTIFICATION_ID, notification)
    }
}
