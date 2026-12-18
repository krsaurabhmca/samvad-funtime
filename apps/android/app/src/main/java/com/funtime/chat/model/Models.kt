package com.funtime.chat.model

import org.json.JSONArray
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import java.util.UUID

data class User(
    val id: Long,
    val username: String,
    val displayName: String,
    val email: String? = null,
    val mobile: String? = null,
    val avatarUrl: String? = null,
    val role: String = "user",
    val lastSeenAt: String? = null,
    val createdAt: String = ""
)

data class Member(
    val userId: Long,
    val username: String,
    val displayName: String,
    val avatarUrl: String? = null,
    val role: String = "member",
    val lastReadMessageId: Long = 0,
    val online: Boolean = false,
    val joinedAt: String = "",
    val lastSeenAt: String? = null
)

data class Attachment(
    val id: Long,
    val uploaderId: Long,
    val fileName: String,
    val mimeType: String,
    val sizeBytes: Long,
    val sha256: String = "",
    val downloadUrl: String = "",
    val createdAt: String = ""
)

data class VaultDocument(
    val attachment: Attachment,
    val messageId: Long,
    val senderId: Long,
    val senderName: String
)

data class ReplyPreview(
    val id: Long,
    val senderId: Long,
    val senderName: String,
    val senderUsername: String,
    val type: String = "text",
    val body: String? = null,
    val attachmentName: String? = null
)

data class Message(
    val id: Long,
    val conversationId: Long,
    val senderId: Long,
    val senderUsername: String,
    val senderName: String,
    val clientMsgId: String? = null,
    val type: String = "text",
    val body: String? = null,
    val attachment: Attachment? = null,
    val replyToId: Long? = null,
    val replyTo: ReplyPreview? = null,
    val forwardedFromId: Long? = null,
    val createdAt: String = "",
    val editedAt: String? = null
)

data class Conversation(
    val id: Long,
    val type: String,
    val title: String? = null,
    val description: String? = null,
    val avatarUrl: String? = null,
    val onlyAdminsPost: Boolean = false,
    val isPinned: Boolean = false,
    val pinnedAt: String? = null,
    val createdBy: Long = 0,
    val lastMessageAt: String? = null,
    val createdAt: String = "",
    val unreadCount: Int = 0,
    val lastMessage: Message? = null,
    val members: List<Member> = emptyList()
)

data class StatusItem(
    val id: Long,
    val userId: Long,
    val username: String,
    val displayName: String,
    val avatarUrl: String? = null,
    val type: String = "text",
    val textBody: String? = null,
    val linkUrl: String? = null,
    val bgColor: String = "#008069",
    val attachmentId: Long? = null,
    val mediaUrl: String? = null,
    val viewCount: Int = 0,
    val viewedByMe: Boolean = false,
    val createdAt: String = "",
    val expiresAt: String = ""
)

data class StatusViewer(
    val userId: Long,
    val username: String,
    val displayName: String,
    val avatarUrl: String? = null,
    val viewedAt: String = ""
)

data class LinkPreview(
    val url: String,
    val title: String,
    val description: String,
    val imageUrl: String? = null,
    val siteName: String? = null,
    val domain: String = ""
)

enum class ReceiptStatus { SENT, DELIVERED, READ }

enum class SocketStatus { DISCONNECTED, CONNECTING, CONNECTED }

fun JSONObject.optStringOrNull(key: String): String? {
    if (!has(key) || isNull(key)) return null
    val v = optString(key, "")
    return v.ifBlank { null }
}

fun JSONObject.optLongOrNull(key: String): Long? {
    if (!has(key) || isNull(key)) return null
    return optLong(key)
}

fun parseUser(obj: JSONObject): User = User(
    id = obj.optLong("id"),
    username = obj.optString("username"),
    displayName = obj.optString("display_name"),
    email = obj.optStringOrNull("email"),
    mobile = obj.optStringOrNull("mobile"),
    avatarUrl = obj.optStringOrNull("avatar_url"),
    role = obj.optString("role", "user").ifBlank { "user" },
    lastSeenAt = obj.optStringOrNull("last_seen_at"),
    createdAt = obj.optString("created_at")
)

fun parseMember(obj: JSONObject): Member = Member(
    userId = obj.optLong("user_id"),
    username = obj.optString("username"),
    displayName = obj.optString("display_name"),
    avatarUrl = obj.optStringOrNull("avatar_url"),
    role = obj.optString("role", "member"),
    lastReadMessageId = obj.optLong("last_read_message_id", 0L),
    online = obj.optBoolean("online", false),
    joinedAt = obj.optString("joined_at"),
    lastSeenAt = obj.optStringOrNull("last_seen_at")
)

fun parseAttachment(obj: JSONObject): Attachment = Attachment(
    id = obj.optLong("id"),
    uploaderId = obj.optLong("uploader_id"),
    fileName = obj.optString("file_name"),
    mimeType = obj.optString("mime_type"),
    sizeBytes = obj.optLong("size_bytes"),
    sha256 = obj.optString("sha256"),
    downloadUrl = obj.optString("download_url"),
    createdAt = obj.optString("created_at")
)

fun parseReplyPreview(obj: JSONObject): ReplyPreview = ReplyPreview(
    id = obj.optLong("id"),
    senderId = obj.optLong("sender_id"),
    senderName = obj.optString("sender_name"),
    senderUsername = obj.optString("sender_username"),
    type = obj.optString("type", "text"),
    body = obj.optStringOrNull("body"),
    attachmentName = obj.optStringOrNull("attachment_name")
)

fun parseMessage(obj: JSONObject): Message = Message(
    id = obj.optLong("id"),
    conversationId = obj.optLong("conversation_id"),
    senderId = obj.optLong("sender_id"),
    senderUsername = obj.optString("sender_username"),
    senderName = obj.optString("sender_name"),
    clientMsgId = obj.optStringOrNull("client_msg_id"),
    type = obj.optString("type", "text"),
    body = obj.optStringOrNull("body"),
    attachment = obj.optJSONObject("attachment")?.let(::parseAttachment),
    replyToId = obj.optLongOrNull("reply_to_id"),
    replyTo = obj.optJSONObject("reply_to")?.let(::parseReplyPreview),
    forwardedFromId = obj.optLongOrNull("forwarded_from_id"),
    createdAt = obj.optString("created_at"),
    editedAt = obj.optStringOrNull("edited_at")
)

fun parseConversation(obj: JSONObject): Conversation {
    val membersArr = obj.optJSONArray("members") ?: JSONArray()
    val members = buildList {
        for (i in 0 until membersArr.length()) {
            membersArr.optJSONObject(i)?.let { add(parseMember(it)) }
        }
    }
    return Conversation(
        id = obj.optLong("id"),
        type = obj.optString("type", "direct"),
        title = obj.optStringOrNull("title"),
        description = obj.optStringOrNull("description"),
        avatarUrl = obj.optStringOrNull("avatar_url"),
        onlyAdminsPost = obj.optBoolean("only_admins_post", false),
        isPinned = obj.optBoolean("is_pinned", false),
        pinnedAt = obj.optStringOrNull("pinned_at"),
        createdBy = obj.optLong("created_by"),
        lastMessageAt = obj.optStringOrNull("last_message_at"),
        createdAt = obj.optString("created_at"),
        unreadCount = obj.optInt("unread_count", 0),
        lastMessage = obj.optJSONObject("last_message")?.let(::parseMessage),
        members = members
    )
}

fun parseStatusItem(obj: JSONObject): StatusItem = StatusItem(
    id = obj.optLong("id"),
    userId = obj.optLong("user_id"),
    username = obj.optString("username"),
    displayName = obj.optString("display_name"),
    avatarUrl = obj.optStringOrNull("avatar_url"),
    type = obj.optString("type", "text"),
    textBody = obj.optStringOrNull("text_body"),
    linkUrl = obj.optStringOrNull("link_url"),
    bgColor = obj.optString("bg_color", "#008069"),
    attachmentId = obj.optLongOrNull("attachment_id"),
    mediaUrl = obj.optStringOrNull("media_url"),
    viewCount = obj.optInt("view_count", 0),
    viewedByMe = obj.optBoolean("viewed_by_me", false),
    createdAt = obj.optString("created_at"),
    expiresAt = obj.optString("expires_at")
)

fun parseStatusViewer(obj: JSONObject): StatusViewer = StatusViewer(
    userId = obj.optLong("user_id"),
    username = obj.optString("username"),
    displayName = obj.optString("display_name"),
    avatarUrl = obj.optStringOrNull("avatar_url"),
    viewedAt = obj.optString("viewed_at")
)

fun Conversation.peerMember(currentUserId: Long): Member? {
    if (type != "direct") return null
    return members.firstOrNull { it.userId != currentUserId } ?: members.firstOrNull()
}

fun Conversation.displayTitle(currentUserId: Long): String {
    if (type == "group" || type == "broadcast") {
        val fallback = if (type == "broadcast") "Broadcast #$id" else "Group #$id"
        return title?.takeIf { it.isNotBlank() } ?: fallback
    }
    val peer = peerMember(currentUserId)
    return peer?.displayName?.takeIf { it.isNotBlank() } ?: peer?.username ?: "Chat #$id"
}

fun getReceiptStatus(message: Message, conversation: Conversation, currentUserId: Long): ReceiptStatus {
    if (conversation.type == "broadcast") return ReceiptStatus.SENT
    val peers = conversation.members.filter { it.userId != currentUserId }
    if (peers.isEmpty()) return ReceiptStatus.SENT
    if (peers.any { it.lastReadMessageId >= message.id }) return ReceiptStatus.READ
    val msgMs = parseIsoMillis(message.createdAt)
    val delivered = peers.any { m ->
        if (m.online) return@any true
        val seenMs = parseIsoMillis(m.lastSeenAt)
        msgMs != null && seenMs != null && seenMs >= msgMs
    }
    return if (delivered) ReceiptStatus.DELIVERED else ReceiptStatus.SENT
}

private val isoParsers = listOf(
    "yyyy-MM-dd'T'HH:mm:ss.SSSXXX",
    "yyyy-MM-dd'T'HH:mm:ssXXX",
    "yyyy-MM-dd'T'HH:mm:ss.SSS'Z'",
    "yyyy-MM-dd'T'HH:mm:ss'Z'"
)

fun parseIsoMillis(iso: String?): Long? {
    if (iso.isNullOrBlank()) return null
    for (pattern in isoParsers) {
        try {
            val sdf = SimpleDateFormat(pattern, Locale.US)
            if (pattern.endsWith("'Z'")) {
                sdf.timeZone = TimeZone.getTimeZone("UTC")
            }
            return sdf.parse(iso)?.time
        } catch (_: Exception) {
        }
    }
    return null
}

fun formatTime(iso: String?): String {
    val ms = parseIsoMillis(iso) ?: return ""
    val sdf = SimpleDateFormat("hh:mm a", Locale.getDefault())
    return sdf.format(Date(ms))
}

fun formatFileSize(bytes: Long): String {
    if (bytes < 1024) return "$bytes B"
    val units = arrayOf("KB", "MB", "GB")
    var value = bytes.toDouble() / 1024.0
    var idx = 0
    while (value >= 1024.0 && idx < units.size - 1) {
        value /= 1024.0
        idx++
    }
    return if (value >= 10) "${value.toInt()} ${units[idx]}" else String.format(Locale.US, "%.1f %s", value, units[idx])
}

fun getInitials(label: String): String {
    val parts = label.trim().split(Regex("\\s+")).filter { it.isNotEmpty() }
    return when {
        parts.isEmpty() -> "?"
        parts.size == 1 -> parts[0].take(2).uppercase()
        else -> "${parts[0][0]}${parts[1][0]}".uppercase()
    }
}

fun makeClientMsgId(): String = "ft_${System.currentTimeMillis()}_${UUID.randomUUID().toString().take(8)}"

private val URL_REGEX = Regex("""https?://[^\s<>"']+""", RegexOption.IGNORE_CASE)
private val YT_ID_REGEX = Regex("""^[a-zA-Z0-9_-]{11}$""")

fun extractFirstUrl(text: String?): String? {
    if (text.isNullOrBlank()) return null
    val match = URL_REGEX.find(text)?.value ?: return null
    return match.trimEnd('.', ',', '!', '?', ';', ':', ')', ']')
}

fun extractYouTubeId(rawUrl: String?): String? {
    if (rawUrl.isNullOrBlank()) return null
    return try {
        val uri = android.net.Uri.parse(rawUrl.trim())
        val host = (uri.host ?: "").lowercase().removePrefix("www.").removePrefix("m.")
        val segments = uri.pathSegments ?: emptyList()
        val id = when (host) {
            "youtu.be" -> segments.firstOrNull().orEmpty()
            "youtube.com", "youtube-nocookie.com" -> {
                uri.getQueryParameter("v")
                    ?: if (segments.size >= 2 && segments[0] in listOf("shorts", "embed", "live")) segments[1] else ""
            }
            else -> ""
        }
        if (YT_ID_REGEX.matches(id)) id else null
    } catch (_: Exception) {
        null
    }
}

fun isImageAttachment(mimeType: String?, fileName: String?): Boolean {
    if (!mimeType.isNullOrBlank() && mimeType.lowercase().startsWith("image/")) return true
    return Regex("""\.(png|jpe?g|gif|webp|bmp)$""", RegexOption.IGNORE_CASE).containsMatchIn(fileName.orEmpty())
}

fun isPdfAttachment(mimeType: String?, fileName: String?): Boolean {
    if (!mimeType.isNullOrBlank() && mimeType.equals("application/pdf", ignoreCase = true)) return true
    return Regex("""\.pdf$""", RegexOption.IGNORE_CASE).containsMatchIn(fileName.orEmpty())
}

fun isAudioAttachment(mimeType: String?, fileName: String?): Boolean {
    if (!mimeType.isNullOrBlank() && mimeType.lowercase().startsWith("audio/")) return true
    return Regex("""\.(m4a|mp3|ogg|oga|opus|wav|webm|aac|3gp)$""", RegexOption.IGNORE_CASE).containsMatchIn(fileName.orEmpty())
}
