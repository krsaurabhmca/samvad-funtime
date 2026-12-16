package com.funtime.chat.push

import android.content.Context
import com.funtime.chat.data.FuntimeApi
import com.funtime.chat.data.FuntimeSocket
import com.funtime.chat.data.SessionStore
import com.funtime.chat.data.SocketEvents
import com.funtime.chat.model.Conversation
import com.funtime.chat.model.Message
import com.funtime.chat.model.SocketStatus
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.CopyOnWriteArraySet

object FuntimeRuntime {
    @Volatile
    private var appContext: Context? = null

    @Volatile
    private var sharedApi: FuntimeApi? = null

    @Volatile
    private var sharedSocket: FuntimeSocket? = null

    @Volatile
    private var connectedToken: String? = null

    @Volatile
    var socketStatus: SocketStatus = SocketStatus.DISCONNECTED
        private set

    @Volatile
    var activeConversationId: Long? = null

    @Volatile
    var isAppInForeground: Boolean = false

    @Volatile
    var currentUserId: Long = 0L

    val conversationTitles = ConcurrentHashMap<Long, String>()
    private val listeners = CopyOnWriteArraySet<SocketEvents>()

    private val hubListener = object : SocketEvents {
        override fun onStatus(status: SocketStatus) {
            socketStatus = status
            listeners.forEach { it.onStatus(status) }
        }

        override fun onMessageCreated(msg: Message) {
            listeners.forEach { it.onMessageCreated(msg) }
            val ctx = appContext ?: return
            val myId = if (currentUserId > 0L) currentUserId else SessionStore(ctx).userId
            val shouldNotify = msg.senderId != myId &&
                msg.type != "system" &&
                (!isAppInForeground || activeConversationId != msg.conversationId)
            if (shouldNotify) {
                NotificationHelper.showMessageNotification(
                    ctx,
                    msg,
                    conversationTitles[msg.conversationId]
                )
            }
        }

        override fun onMessageUpdated(msg: Message) {
            listeners.forEach { it.onMessageUpdated(msg) }
        }

        override fun onMessageDeleted(conversationId: Long, messageIds: List<Long>) {
            listeners.forEach { it.onMessageDeleted(conversationId, messageIds) }
        }

        override fun onMessageRead(conversationId: Long, userId: Long, messageId: Long) {
            listeners.forEach { it.onMessageRead(conversationId, userId, messageId) }
        }

        override fun onTyping(conversationId: Long, userId: Long, isTyping: Boolean) {
            listeners.forEach { it.onTyping(conversationId, userId, isTyping) }
        }

        override fun onPresence(userId: Long, online: Boolean) {
            listeners.forEach { it.onPresence(userId, online) }
        }

        override fun onConversationUpdated(conv: Conversation) {
            listeners.forEach { it.onConversationUpdated(conv) }
        }

        override fun onConversationRemoved(conversationId: Long) {
            listeners.forEach { it.onConversationRemoved(conversationId) }
        }
    }

    @Synchronized
    fun getApi(context: Context): FuntimeApi {
        val ctx = context.applicationContext
        appContext = ctx
        val session = SessionStore(ctx)
        if (currentUserId == 0L && session.userId > 0L) {
            currentUserId = session.userId
        }
        val existing = sharedApi
        if (existing != null && existing.baseUrl == session.serverUrl) {
            if (existing.token != session.token) {
                existing.token = session.token
            }
            return existing
        }
        val created = FuntimeApi(session.serverUrl).apply { token = session.token }
        sharedApi = created
        return created
    }

    @Synchronized
    fun getSocket(context: Context): FuntimeSocket {
        val api = getApi(context)
        val existing = sharedSocket
        if (existing != null) return existing
        val created = FuntimeSocket(api, hubListener)
        sharedSocket = created
        return created
    }

    @Synchronized
    fun ensureConnected(context: Context) {
        val ctx = context.applicationContext
        appContext = ctx
        val session = SessionStore(ctx)
        val tok = session.token?.takeIf { it.isNotBlank() } ?: return
        if (currentUserId == 0L && session.userId > 0L) {
            currentUserId = session.userId
        }
        val api = getApi(ctx)
        api.token = tok
        val socket = getSocket(ctx)
        if (connectedToken != tok || socketStatus == SocketStatus.DISCONNECTED) {
            connectedToken = tok
            socket.connect(tok)
        }
    }

    @Synchronized
    fun disconnect() {
        connectedToken = null
        currentUserId = 0L
        activeConversationId = null
        conversationTitles.clear()
        sharedSocket?.disconnect()
        sharedApi?.token = null
        socketStatus = SocketStatus.DISCONNECTED
    }

    fun addListener(listener: SocketEvents) {
        listeners.add(listener)
        listener.onStatus(socketStatus)
    }

    fun removeListener(listener: SocketEvents) {
        listeners.remove(listener)
    }
}
