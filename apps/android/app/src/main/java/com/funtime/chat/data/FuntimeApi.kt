package com.funtime.chat.data

import com.funtime.chat.model.Attachment
import com.funtime.chat.model.Conversation
import com.funtime.chat.model.LinkPreview
import com.funtime.chat.model.Message
import com.funtime.chat.model.StatusItem
import com.funtime.chat.model.StatusViewer
import com.funtime.chat.model.User
import com.funtime.chat.model.VaultDocument
import com.funtime.chat.model.optStringOrNull
import com.funtime.chat.model.parseAttachment
import com.funtime.chat.model.parseConversation
import com.funtime.chat.model.parseMessage
import com.funtime.chat.model.parseStatusItem
import com.funtime.chat.model.parseStatusViewer
import com.funtime.chat.model.parseUser
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.MultipartBody
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody
import okhttp3.RequestBody.Companion.toRequestBody
import okio.BufferedSink
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.net.URLEncoder
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.TimeUnit

class ApiException(val status: Int, message: String) : Exception(message)

class FuntimeApi(initialBaseUrl: String) {
    @Volatile
    var baseUrl: String = initialBaseUrl.trimEnd('/')
        private set

    @Volatile
    var token: String? = null

    private val previewCache = ConcurrentHashMap<String, LinkPreview>()

    val client: OkHttpClient = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(45, TimeUnit.SECONDS)
        .writeTimeout(60, TimeUnit.SECONDS)
        .pingInterval(25, TimeUnit.SECONDS)
        .build()

    fun setBaseUrl(url: String) {
        baseUrl = url.trim().trimEnd('/')
    }

    private suspend fun requestJson(
        path: String,
        method: String = "GET",
        jsonBody: JSONObject? = null
    ): JSONObject = withContext(Dispatchers.IO) {
        val builder = Request.Builder().url("$baseUrl$path")
        token?.let { builder.header("Authorization", "Bearer $it") }

        val body = jsonBody?.toString()?.toRequestBody("application/json; charset=utf-8".toMediaType())
        when (method) {
            "GET" -> builder.get()
            "POST" -> builder.post(body ?: "".toRequestBody(null))
            "PATCH" -> builder.patch(body ?: "".toRequestBody(null))
            "PUT" -> builder.put(body ?: "".toRequestBody(null))
            "DELETE" -> if (body != null) builder.delete(body) else builder.delete()
        }

        client.newCall(builder.build()).execute().use { resp ->
            val raw = resp.body?.string().orEmpty()
            val obj = try {
                if (raw.isNotBlank()) JSONObject(raw) else JSONObject()
            } catch (_: Exception) {
                JSONObject()
            }
            if (!resp.isSuccessful) {
                val err = obj.optString("error").ifBlank { "Request failed (${resp.code})" }
                throw ApiException(resp.code, err)
            }
            obj
        }
    }

    suspend fun register(displayName: String, mobile: String, password: String): Pair<String, User> {
        val payload = JSONObject()
            .put("display_name", displayName)
            .put("mobile", mobile)
            .put("password", password)
        val res = requestJson("/v1/auth/register", "POST", payload)
        return res.getString("token") to parseUser(res.getJSONObject("user"))
    }

    suspend fun login(identifier: String, password: String): Pair<String, User> {
        val payload = JSONObject()
            .put("identifier", identifier)
            .put("password", password)
        val res = requestJson("/v1/auth/login", "POST", payload)
        return res.getString("token") to parseUser(res.getJSONObject("user"))
    }

    suspend fun me(): User {
        val res = requestJson("/v1/me")
        return parseUser(res.getJSONObject("user"))
    }

    suspend fun updateProfile(
        displayName: String? = null,
        username: String? = null,
        email: String? = null,
        mobile: String? = null,
        avatarUrl: String? = null
    ): User {
        val payload = JSONObject()
        displayName?.let { payload.put("display_name", it) }
        username?.let { payload.put("username", it) }
        email?.let { payload.put("email", it) }
        mobile?.let { payload.put("mobile", it) }
        avatarUrl?.let { payload.put("avatar_url", it) }
        val res = requestJson("/v1/me", "PATCH", payload)
        return parseUser(res.getJSONObject("user"))
    }

    suspend fun changePassword(currentPassword: String, newPassword: String) {
        val payload = JSONObject()
            .put("current_password", currentPassword)
            .put("new_password", newPassword)
        requestJson("/v1/me/password", "POST", payload)
    }

    suspend fun uploadAvatar(fileName: String, mimeType: String, bytes: ByteArray): User =
        withContext(Dispatchers.IO) {
            val fileBody = bytes.toRequestBody(mimeType.toMediaType())
            val multipart = MultipartBody.Builder()
                .setType(MultipartBody.FORM)
                .addFormDataPart("file", fileName, fileBody)
                .build()
            val req = Request.Builder()
                .url("$baseUrl/v1/me/avatar")
                .apply { token?.let { header("Authorization", "Bearer $it") } }
                .post(multipart)
                .build()
            client.newCall(req).execute().use { resp ->
                val raw = resp.body?.string().orEmpty()
                val obj = try { JSONObject(raw) } catch (_: Exception) { JSONObject() }
                if (!resp.isSuccessful) {
                    throw ApiException(resp.code, obj.optString("error").ifBlank { "Upload failed (${resp.code})" })
                }
                parseUser(obj.getJSONObject("user"))
            }
        }

    suspend fun searchUsers(query: String, exact: Boolean = false): List<User> {
        val enc = URLEncoder.encode(query, "UTF-8")
        val exactParam = if (exact) "&exact=1" else ""
        val res = requestJson("/v1/users?q=$enc$exactParam")
        val arr = res.optJSONArray("users") ?: JSONArray()
        return buildList {
            for (i in 0 until arr.length()) {
                arr.optJSONObject(i)?.let { add(parseUser(it)) }
            }
        }
    }

    suspend fun listContacts(): List<User> {
        val res = requestJson("/v1/contacts")
        val arr = res.optJSONArray("contacts") ?: JSONArray()
        return buildList {
            for (i in 0 until arr.length()) {
                arr.optJSONObject(i)?.let { add(parseUser(it)) }
            }
        }
    }

    suspend fun listConversations(): List<Conversation> {
        val res = requestJson("/v1/conversations")
        val arr = res.optJSONArray("conversations") ?: JSONArray()
        return buildList {
            for (i in 0 until arr.length()) {
                arr.optJSONObject(i)?.let { add(parseConversation(it)) }
            }
        }
    }

    suspend fun getConversation(convId: Long): Conversation {
        val res = requestJson("/v1/conversations/$convId")
        return parseConversation(res.getJSONObject("conversation"))
    }

    suspend fun createOrGetDirect(peerUserId: Long): Conversation {
        val payload = JSONObject().put("peer_user_id", peerUserId)
        val res = requestJson("/v1/conversations/direct", "POST", payload)
        return parseConversation(res.getJSONObject("conversation"))
    }

    suspend fun createGroup(title: String, memberIds: List<Long>): Conversation {
        val ids = JSONArray()
        memberIds.forEach { ids.put(it) }
        val payload = JSONObject().put("title", title).put("member_ids", ids)
        val res = requestJson("/v1/conversations/group", "POST", payload)
        return parseConversation(res.getJSONObject("conversation"))
    }

    suspend fun createBroadcast(title: String, recipientIds: List<Long>): Conversation {
        val ids = JSONArray()
        recipientIds.forEach { ids.put(it) }
        val payload = JSONObject().put("title", title).put("recipient_ids", ids)
        val res = requestJson("/v1/conversations/broadcast", "POST", payload)
        return parseConversation(res.getJSONObject("conversation"))
    }

    suspend fun updateConversation(
        convId: Long,
        title: String? = null,
        description: String? = null,
        onlyAdminsPost: Boolean? = null
    ): Conversation {
        val payload = JSONObject().apply {
            if (title != null) put("title", title)
            if (description != null) put("description", description)
            if (onlyAdminsPost != null) put("only_admins_post", onlyAdminsPost)
        }
        val res = requestJson("/v1/conversations/$convId", "PATCH", payload)
        return parseConversation(res.getJSONObject("conversation"))
    }

    suspend fun uploadConversationAvatar(
        convId: Long,
        fileName: String,
        mimeType: String,
        bytes: ByteArray
    ): Conversation = withContext(Dispatchers.IO) {
        val fileBody = bytes.toRequestBody(mimeType.toMediaType())
        val multipart = MultipartBody.Builder()
            .setType(MultipartBody.FORM)
            .addFormDataPart("file", fileName, fileBody)
            .build()
        val req = Request.Builder()
            .url("$baseUrl/v1/conversations/$convId/avatar")
            .apply { token?.let { header("Authorization", "Bearer $it") } }
            .post(multipart)
            .build()
        client.newCall(req).execute().use { resp ->
            val raw = resp.body?.string().orEmpty()
            val obj = try { JSONObject(raw) } catch (_: Exception) { JSONObject() }
            if (!resp.isSuccessful) {
                throw ApiException(resp.code, obj.optString("error").ifBlank { "Upload failed (${resp.code})" })
            }
            parseConversation(obj.getJSONObject("conversation"))
        }
    }

    suspend fun addGroupMember(convId: Long, userId: Long): Conversation {
        val payload = JSONObject().put("user_id", userId)
        val res = requestJson("/v1/conversations/$convId/members", "POST", payload)
        return parseConversation(res.getJSONObject("conversation"))
    }

    suspend fun updateGroupMemberRole(convId: Long, userId: Long, role: String): Conversation {
        val payload = JSONObject().put("role", role)
        val res = requestJson("/v1/conversations/$convId/members/$userId", "PATCH", payload)
        return parseConversation(res.getJSONObject("conversation"))
    }

    suspend fun removeGroupMember(convId: Long, userId: Long) {
        requestJson("/v1/conversations/$convId/members/$userId", "DELETE")
    }

    suspend fun pinConversation(convId: Long, pinned: Boolean) {
        val payload = JSONObject().put("pinned", pinned)
        requestJson("/v1/conversations/$convId/pin", "POST", payload)
    }

    suspend fun deleteConversation(convId: Long) {
        requestJson("/v1/conversations/$convId", "DELETE")
    }

    suspend fun listStatuses(): List<StatusItem> {
        val res = requestJson("/v1/statuses")
        val arr = res.optJSONArray("statuses") ?: JSONArray()
        return buildList {
            for (i in 0 until arr.length()) {
                arr.optJSONObject(i)?.let { add(parseStatusItem(it)) }
            }
        }
    }

    suspend fun createStatus(textBody: String?, linkUrl: String?, bgColor: String): StatusItem {
        val payload = JSONObject()
            .put("type", "text")
            .put("bg_color", bgColor)
            .apply {
                if (!textBody.isNullOrBlank()) put("text_body", textBody)
                if (!linkUrl.isNullOrBlank()) put("link_url", linkUrl)
            }
        val res = requestJson("/v1/statuses", "POST", payload)
        return parseStatusItem(res.getJSONObject("status"))
    }

    suspend fun uploadStatusMedia(
        fileName: String,
        mimeType: String,
        bytes: ByteArray,
        textBody: String?,
        linkUrl: String?,
        bgColor: String = "#008069"
    ): StatusItem = withContext(Dispatchers.IO) {
        val fileBody = bytes.toRequestBody(mimeType.toMediaType())
        val multipart = MultipartBody.Builder()
            .setType(MultipartBody.FORM)
            .addFormDataPart("file", fileName, fileBody)
            .putPartIfNotBlank("text_body", textBody)
            .putPartIfNotBlank("link_url", linkUrl)
            .addFormDataPart("bg_color", bgColor)
            .build()
        val req = Request.Builder()
            .url("$baseUrl/v1/statuses/media")
            .apply { token?.let { header("Authorization", "Bearer $it") } }
            .post(multipart)
            .build()
        client.newCall(req).execute().use { resp ->
            val raw = resp.body?.string().orEmpty()
            val obj = try { JSONObject(raw) } catch (_: Exception) { JSONObject() }
            if (!resp.isSuccessful) {
                throw ApiException(resp.code, obj.optString("error").ifBlank { "Upload failed (${resp.code})" })
            }
            parseStatusItem(obj.getJSONObject("status"))
        }
    }

    private fun MultipartBody.Builder.putPartIfNotBlank(name: String, value: String?): MultipartBody.Builder {
        if (!value.isNullOrBlank()) addFormDataPart(name, value)
        return this
    }

    suspend fun viewStatus(statusId: Long): Int {
        val res = requestJson("/v1/statuses/$statusId/view", "POST", JSONObject())
        return res.optInt("view_count", 0)
    }

    suspend fun getStatusViewers(statusId: Long): List<StatusViewer> {
        val res = requestJson("/v1/statuses/$statusId/views")
        val arr = res.optJSONArray("viewers") ?: JSONArray()
        return buildList {
            for (i in 0 until arr.length()) {
                arr.optJSONObject(i)?.let { add(parseStatusViewer(it)) }
            }
        }
    }

    suspend fun deleteStatus(statusId: Long) {
        requestJson("/v1/statuses/$statusId", "DELETE")
    }

    suspend fun listMessages(convId: Long, limit: Int = 60): List<Message> {
        val res = requestJson("/v1/conversations/$convId/messages?limit=$limit")
        val arr = res.optJSONArray("messages") ?: JSONArray()
        return buildList {
            for (i in 0 until arr.length()) {
                arr.optJSONObject(i)?.let { add(parseMessage(it)) }
            }
        }
    }

    suspend fun sendMessage(
        convId: Long,
        body: String,
        clientMsgId: String,
        replyToId: Long? = null
    ): Message {
        val payload = JSONObject()
            .put("type", "text")
            .put("body", body)
            .put("client_msg_id", clientMsgId)
            .apply { if (replyToId != null && replyToId > 0) put("reply_to_id", replyToId) }
        val res = requestJson("/v1/conversations/$convId/messages", "POST", payload)
        return parseMessage(res.getJSONObject("message"))
    }

    suspend fun editMessage(messageId: Long, body: String): Message {
        val payload = JSONObject().put("body", body)
        val res = requestJson("/v1/messages/$messageId", "PATCH", payload)
        return parseMessage(res.getJSONObject("message"))
    }

    suspend fun deleteMessage(messageId: Long) {
        requestJson("/v1/messages/$messageId", "DELETE")
    }

    suspend fun deleteMessages(convId: Long, messageIds: List<Long>) {
        val ids = JSONArray()
        messageIds.forEach { ids.put(it) }
        val payload = JSONObject().put("message_ids", ids)
        requestJson("/v1/conversations/$convId/messages/delete", "POST", payload)
    }

    suspend fun forwardMessages(messageIds: List<Long>, targetConversationIds: List<Long>) {
        val mIds = JSONArray().apply { messageIds.forEach { put(it) } }
        val cIds = JSONArray().apply { targetConversationIds.forEach { put(it) } }
        val payload = JSONObject()
            .put("message_ids", mIds)
            .put("target_conversation_ids", cIds)
        requestJson("/v1/messages/forward", "POST", payload)
    }

    suspend fun markRead(convId: Long, messageId: Long) {
        val payload = JSONObject().put("message_id", messageId)
        requestJson("/v1/conversations/$convId/read", "POST", payload)
    }

    suspend fun uploadDocument(
        convId: Long,
        fileName: String,
        mimeType: String,
        bytes: ByteArray,
        caption: String?,
        clientMsgId: String,
        onProgress: (Int) -> Unit,
        replyToId: Long? = null
    ): Message = withContext(Dispatchers.IO) {
        val progressBody = object : RequestBody() {
            override fun contentType() = mimeType.toMediaType()
            override fun contentLength() = bytes.size.toLong()
            override fun writeTo(sink: BufferedSink) {
                var offset = 0
                val chunk = 16 * 1024
                while (offset < bytes.size) {
                    val count = minOf(chunk, bytes.size - offset)
                    sink.write(bytes, offset, count)
                    offset += count
                    val pct = ((offset.toLong() * 100L) / bytes.size.coerceAtLeast(1)).toInt()
                    onProgress(pct)
                }
            }
        }

        val multipart = MultipartBody.Builder()
            .setType(MultipartBody.FORM)
            .addFormDataPart("file", fileName, progressBody)
            .addFormDataPart("conversation_id", convId.toString())
            .addFormDataPart("client_msg_id", clientMsgId)
            .apply {
                if (!caption.isNullOrBlank()) addFormDataPart("body", caption)
                if (replyToId != null && replyToId > 0) addFormDataPart("reply_to_id", replyToId.toString())
            }
            .build()

        val req = Request.Builder()
            .url("$baseUrl/v1/documents")
            .apply { token?.let { header("Authorization", "Bearer $it") } }
            .post(multipart)
            .build()

        client.newCall(req).execute().use { resp ->
            val raw = resp.body?.string().orEmpty()
            val obj = try { JSONObject(raw) } catch (_: Exception) { JSONObject() }
            if (!resp.isSuccessful) {
                throw ApiException(resp.code, obj.optString("error").ifBlank { "Upload failed (${resp.code})" })
            }
            parseMessage(obj.getJSONObject("message"))
        }
    }

    suspend fun listConversationDocuments(convId: Long, kind: String? = null): List<VaultDocument> {
        val qs = if (!kind.isNullOrBlank()) "?kind=$kind" else ""
        val res = requestJson("/v1/conversations/$convId/documents$qs")
        val arr = res.optJSONArray("documents") ?: JSONArray()
        return buildList {
            for (i in 0 until arr.length()) {
                val item = arr.optJSONObject(i) ?: continue
                add(
                    VaultDocument(
                        attachment = parseAttachment(item),
                        messageId = item.optLong("message_id"),
                        senderId = item.optLong("sender_id"),
                        senderName = item.optString("sender_name")
                    )
                )
            }
        }
    }

    suspend fun getLinkPreview(url: String): LinkPreview {
        previewCache[url]?.let { return it }
        val enc = URLEncoder.encode(url, "UTF-8")
        val res = requestJson("/v1/link-preview?url=$enc")
        val obj = res.getJSONObject("preview")
        val preview = LinkPreview(
            url = obj.optString("url", url),
            title = obj.optString("title"),
            description = obj.optString("description"),
            imageUrl = obj.optStringOrNull("image_url"),
            siteName = obj.optStringOrNull("site_name"),
            domain = obj.optString("domain")
        )
        previewCache[url] = preview
        return preview
    }

    fun getDocumentUrl(attachmentId: Long, download: Boolean = false): String {
        val params = buildList {
            if (download) add("download=1")
            token?.let { add("token=${URLEncoder.encode(it, "UTF-8")}") }
        }
        val qs = if (params.isEmpty()) "" else "?${params.joinToString("&")}"
        return "$baseUrl/v1/documents/$attachmentId$qs"
    }

    fun resolveAssetUrl(pathOrUrl: String?): String? {
        if (pathOrUrl.isNullOrBlank()) return null
        if (pathOrUrl.startsWith("http://") || pathOrUrl.startsWith("https://")) return pathOrUrl
        val clean = if (pathOrUrl.startsWith("/")) pathOrUrl else "/$pathOrUrl"
        val tok = token ?: return "$baseUrl$clean"
        val sep = if (clean.contains("?")) "&" else "?"
        return "$baseUrl$clean${sep}token=${URLEncoder.encode(tok, "UTF-8")}"
    }

    suspend fun downloadBytes(fullUrl: String): ByteArray = withContext(Dispatchers.IO) {
        val req = Request.Builder().url(fullUrl).get().build()
        client.newCall(req).execute().use { resp ->
            if (!resp.isSuccessful) throw IOException("Download failed (${resp.code})")
            resp.body?.bytes() ?: throw IOException("Empty response")
        }
    }

    suspend fun registerPushToken(platform: String, pushToken: String) {
        val payload = JSONObject()
            .put("platform", platform)
            .put("token", pushToken)
        requestJson("/v1/push-tokens", "POST", payload)
    }

    suspend fun deletePushToken(pushToken: String) {
        val payload = JSONObject().put("token", pushToken)
        requestJson("/v1/push-tokens", "DELETE", payload)
    }

    // ---- Admin Managed Members ----

    suspend fun listManagedMembers(): List<User> {
        val res = requestJson("/v1/admin/members")
        val arr = res.optJSONArray("members") ?: JSONArray()
        return buildList {
            for (i in 0 until arr.length()) {
                arr.optJSONObject(i)?.let { add(parseUser(it)) }
            }
        }
    }

    suspend fun createManagedMember(
        displayName: String,
        username: String,
        password: String,
        mobile: String? = null,
        role: String = "user"
    ): User {
        val payload = JSONObject()
            .put("display_name", displayName)
            .put("username", username)
            .put("password", password)
            .put("role", role)
        if (!mobile.isNullOrBlank()) payload.put("mobile", mobile)
        val res = requestJson("/v1/admin/members", "POST", payload)
        return parseUser(res.getJSONObject("member"))
    }

    suspend fun updateManagedMember(
        memberId: Long,
        displayName: String? = null,
        username: String? = null,
        password: String? = null,
        role: String? = null
    ): User {
        val payload = JSONObject()
        if (displayName != null) payload.put("display_name", displayName)
        if (username != null) payload.put("username", username)
        if (!password.isNullOrEmpty()) payload.put("password", password)
        if (role != null) payload.put("role", role)
        val res = requestJson("/v1/admin/members/$memberId", "PATCH", payload)
        return parseUser(res.getJSONObject("member"))
    }

    suspend fun deleteManagedMember(memberId: Long) {
        requestJson("/v1/admin/members/$memberId", "DELETE")
    }
}
