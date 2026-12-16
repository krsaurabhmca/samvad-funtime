package com.funtime.chat.data

import android.os.Handler
import android.os.Looper
import com.funtime.chat.model.Conversation
import com.funtime.chat.model.Message
import com.funtime.chat.model.SocketStatus
import com.funtime.chat.model.parseConversation
import com.funtime.chat.model.parseMessage
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import org.json.JSONArray
import org.json.JSONObject
import java.net.URLEncoder

interface SocketEvents {
    fun onStatus(status: SocketStatus)
    fun onMessageCreated(msg: Message)
    fun onMessageUpdated(msg: Message)
    fun onMessageDeleted(conversationId: Long, messageIds: List<Long>)
    fun onMessageRead(conversationId: Long, userId: Long, messageId: Long)
    fun onTyping(conversationId: Long, userId: Long, isTyping: Boolean)
    fun onPresence(userId: Long, online: Boolean)
    fun onConversationUpdated(conv: Conversation) {}
    fun onConversationRemoved(conversationId: Long) {}
}

class FuntimeSocket(
    private val api: FuntimeApi,
    private val listener: SocketEvents
) {
    private val mainHandler = Handler(Looper.getMainLooper())
    private var ws: WebSocket? = null
    private var token: String? = null
    private var stopped = true
    private var retryCount = 0

    private val pingRunnable = object : Runnable {
        override fun run() {
            sendJson(JSONObject().put("type", "ping"))
            mainHandler.postDelayed(this, 25_000L)
        }
    }

    private val reconnectRunnable = Runnable {
        openSocket()
    }

    fun connect(jwtToken: String) {
        token = jwtToken
        stopped = false
        retryCount = 0
        openSocket()
    }

    fun disconnect() {
        stopped = true
        mainHandler.removeCallbacks(pingRunnable)
        mainHandler.removeCallbacks(reconnectRunnable)
        ws?.close(1000, "logout")
        ws = null
        mainHandler.post { listener.onStatus(SocketStatus.DISCONNECTED) }
    }

    fun sendTypingStart(conversationId: Long) {
        sendJson(JSONObject().put("type", "typing.start").put("conversation_id", conversationId))
    }

    fun sendTypingStop(conversationId: Long) {
        sendJson(JSONObject().put("type", "typing.stop").put("conversation_id", conversationId))
    }

    fun sendMarkRead(conversationId: Long, messageId: Long) {
        sendJson(
            JSONObject()
                .put("type", "message.read")
                .put("conversation_id", conversationId)
                .put("message_id", messageId)
        )
    }

    private fun sendJson(obj: JSONObject) {
        ws?.send(obj.toString())
    }

    private fun openSocket() {
        val tok = token ?: return
        if (stopped) return

        mainHandler.removeCallbacks(pingRunnable)
        mainHandler.removeCallbacks(reconnectRunnable)
        ws?.cancel()
        ws = null

        mainHandler.post { listener.onStatus(SocketStatus.CONNECTING) }
        val wsBase = api.baseUrl.replaceFirst(Regex("^http", RegexOption.IGNORE_CASE), "ws")
        val url = "$wsBase/v1/ws?token=${URLEncoder.encode(tok, "UTF-8")}"
        val req = Request.Builder().url(url).build()

        ws = api.client.newWebSocket(req, object : WebSocketListener() {
            override fun onOpen(webSocket: WebSocket, response: Response) {
                retryCount = 0
                mainHandler.post {
                    listener.onStatus(SocketStatus.CONNECTED)
                    mainHandler.postDelayed(pingRunnable, 25_000L)
                }
            }

            override fun onMessage(webSocket: WebSocket, text: String) {
                val env = try { JSONObject(text) } catch (_: Exception) { return }
                val type = env.optString("type")
                val payload = env.optJSONObject("payload") ?: return
                mainHandler.post { dispatch(type, payload) }
            }

            override fun onClosing(webSocket: WebSocket, code: Int, reason: String) {
                webSocket.close(1000, null)
            }

            override fun onClosed(webSocket: WebSocket, code: Int, reason: String) {
                scheduleReconnect()
            }

            override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
                scheduleReconnect()
            }
        })
    }

    private fun scheduleReconnect() {
        mainHandler.removeCallbacks(pingRunnable)
        mainHandler.post { listener.onStatus(SocketStatus.DISCONNECTED) }
        if (stopped) return
        val delayMs = minOf(15_000L, 1_000L * (1 shl minOf(retryCount, 4)))
        retryCount++
        mainHandler.removeCallbacks(reconnectRunnable)
        mainHandler.postDelayed(reconnectRunnable, delayMs)
    }

    private fun dispatch(type: String, payload: JSONObject) {
        when (type) {
            "message.created" -> listener.onMessageCreated(parseMessage(payload))
            "message.updated" -> listener.onMessageUpdated(parseMessage(payload))
            "message.deleted" -> {
                val convId = payload.optLong("conversation_id")
                val arr = payload.optJSONArray("message_ids") ?: JSONArray()
                val ids = buildList {
                    for (i in 0 until arr.length()) add(arr.optLong(i))
                }
                listener.onMessageDeleted(convId, ids)
            }
            "message.read" -> listener.onMessageRead(
                payload.optLong("conversation_id"),
                payload.optLong("user_id"),
                payload.optLong("message_id")
            )
            "typing.start" -> listener.onTyping(payload.optLong("conversation_id"), payload.optLong("user_id"), true)
            "typing.stop" -> listener.onTyping(payload.optLong("conversation_id"), payload.optLong("user_id"), false)
            "user.online" -> listener.onPresence(payload.optLong("user_id"), true)
            "user.offline" -> listener.onPresence(payload.optLong("user_id"), false)
            "conversation.updated" -> listener.onConversationUpdated(parseConversation(payload))
            "conversation.removed" -> listener.onConversationRemoved(payload.optLong("conversation_id"))
        }
    }
}
