package com.funtime.chat.push

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.funtime.chat.MainActivity
import com.funtime.chat.R
import com.funtime.chat.model.Message
import com.funtime.chat.model.isAudioAttachment
import com.funtime.chat.model.isImageAttachment

object NotificationHelper {
    const val CHANNEL_MESSAGES = "funtime_messages"
    const val CHANNEL_SYNC = "funtime_sync"
    const val SYNC_NOTIFICATION_ID = 1001
    const val EXTRA_CONVERSATION_ID = "extra_conversation_id"

    fun ensureChannels(context: Context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val mgr = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return

        val messagesChannel = NotificationChannel(
            CHANNEL_MESSAGES,
            "Chat Messages",
            NotificationManager.IMPORTANCE_HIGH
        ).apply {
            description = "Incoming chat messages and media alerts"
            enableVibration(true)
            enableLights(true)
        }

        val syncChannel = NotificationChannel(
            CHANNEL_SYNC,
            "Background Sync",
            NotificationManager.IMPORTANCE_MIN
        ).apply {
            description = "Keeps Funtime connected for instant message alerts"
            setShowBadge(false)
        }

        mgr.createNotificationChannel(messagesChannel)
        mgr.createNotificationChannel(syncChannel)
    }

    fun buildSyncNotification(context: Context): Notification {
        ensureChannels(context)
        val openIntent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        val pi = PendingIntent.getActivity(
            context,
            0,
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        return NotificationCompat.Builder(context, CHANNEL_SYNC)
            .setSmallIcon(R.drawable.ic_stat_samvad)
            .setContentTitle("Funtime")
            .setContentText("Connected for instant messages")
            .setOngoing(true)
            .setSilent(true)
            .setPriority(NotificationCompat.PRIORITY_MIN)
            .setContentIntent(pi)
            .build()
    }

    fun showMessageNotification(
        context: Context,
        msg: Message,
        conversationTitle: String?
    ) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val granted = ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
            if (!granted) return
        }

        ensureChannels(context)
        val intent = Intent(context, MainActivity::class.java).apply {
            action = "com.funtime.chat.OPEN_CHAT_${msg.conversationId}"
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            putExtra(EXTRA_CONVERSATION_ID, msg.conversationId)
            putExtra("conversation_id", msg.conversationId.toString())
        }
        val requestCode = msg.conversationId.toInt().let { if (it == 0) 9999 else it }
        val pi = PendingIntent.getActivity(
            context,
            requestCode,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val sender = msg.senderName.ifBlank { msg.senderUsername.ifBlank { "New message" } }
        val title = if (!conversationTitle.isNullOrBlank() && conversationTitle != sender) {
            "$conversationTitle • $sender"
        } else {
            sender
        }

        val att = msg.attachment
        val preview = when {
            msg.type == "audio" || (att != null && isAudioAttachment(att.mimeType, att.fileName)) -> {
                "🎤 Voice note"
            }
            att != null && isImageAttachment(att.mimeType, att.fileName) -> {
                val cap = msg.body?.takeIf { it.isNotBlank() }?.let { " $it" }.orEmpty()
                "📷 Photo$cap"
            }
            att != null -> {
                val cap = msg.body?.takeIf { it.isNotBlank() }?.let { " • $it" }.orEmpty()
                "📎 ${att.fileName}$cap"
            }
            else -> msg.body?.takeIf { it.isNotBlank() } ?: "Sent a message"
        }

        val notification = NotificationCompat.Builder(context, CHANNEL_MESSAGES)
            .setSmallIcon(R.drawable.ic_stat_samvad)
            .setContentTitle(title)
            .setContentText(preview)
            .setStyle(NotificationCompat.BigTextStyle().bigText(preview))
            .setAutoCancel(true)
            .setCategory(NotificationCompat.CATEGORY_MESSAGE)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setContentIntent(pi)
            .build()

        runCatching {
            NotificationManagerCompat.from(context).notify(requestCode, notification)
        }
    }

    fun cancelConversationNotification(context: Context, convId: Long) {
        val id = convId.toInt().let { if (it == 0) 9999 else it }
        runCatching {
            NotificationManagerCompat.from(context).cancel(id)
        }
    }
}
