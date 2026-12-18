package com.funtime.chat.push

import com.funtime.chat.data.SessionStore
import com.funtime.chat.model.Message
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch

class SamvadMessagingService : FirebaseMessagingService() {
    override fun onNewToken(token: String) {
        super.onNewToken(token)
        val appCtx = applicationContext
        if (SessionStore(appCtx).token.isNullOrBlank()) return
        CoroutineScope(Dispatchers.IO).launch {
            runCatching {
                FuntimeRuntime.getApi(appCtx).registerPushToken("android", token)
            }
        }
    }

    override fun onMessageReceived(remoteMessage: RemoteMessage) {
        super.onMessageReceived(remoteMessage)
        val appCtx = applicationContext
        val data = remoteMessage.data
        val convId = data["conversation_id"]?.toLongOrNull() ?: 0L
        val senderId = data["sender_id"]?.toLongOrNull() ?: 0L
        val myId = SessionStore(appCtx).userId
        if (senderId > 0L && senderId == myId) return
        if (FuntimeRuntime.isAppInForeground && convId > 0L && FuntimeRuntime.activeConversationId == convId) {
            return
        }

        val title = remoteMessage.notification?.title
            ?: data["title"]
            ?: data["sender_name"]
            ?: "Funtime"
        val body = remoteMessage.notification?.body
            ?: data["body"]
            ?: "New message"
        val senderName = data["sender_name"] ?: title

        val synthetic = Message(
            id = data["message_id"]?.toLongOrNull() ?: System.currentTimeMillis(),
            conversationId = convId,
            senderId = senderId,
            senderUsername = data["sender_username"].orEmpty(),
            senderName = senderName,
            type = data["type"] ?: "text",
            body = body
        )
        NotificationHelper.showMessageNotification(appCtx, synthetic, data["conversation_title"])
    }
}
