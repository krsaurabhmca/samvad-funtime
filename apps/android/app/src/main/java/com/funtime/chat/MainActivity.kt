package com.funtime.chat

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.core.content.ContextCompat
import androidx.core.view.WindowCompat
import com.funtime.chat.data.FuntimeApi
import com.funtime.chat.data.SessionStore
import com.funtime.chat.data.SocketEvents
import com.funtime.chat.model.Conversation
import com.funtime.chat.model.Message
import com.funtime.chat.model.SocketStatus
import com.funtime.chat.model.User
import com.funtime.chat.model.displayTitle
import com.funtime.chat.model.parseIsoMillis
import com.funtime.chat.push.FuntimeRuntime
import com.funtime.chat.push.NotificationHelper
import com.funtime.chat.ui.screens.AuthScreen
import com.funtime.chat.ui.screens.ChatScreen
import com.funtime.chat.ui.screens.ConversationsScreen
import com.funtime.chat.ui.screens.GroupSettingsScreen
import com.funtime.chat.ui.screens.ManageMembersScreen
import com.funtime.chat.ui.screens.ProfileScreen
import com.funtime.chat.ui.screens.StatusScreen
import com.funtime.chat.ui.screens.VaultScreen
import com.funtime.chat.ui.theme.FuntimeTheme
import com.funtime.chat.ui.theme.LocalFuntimeColors
import com.google.firebase.messaging.FirebaseMessaging
import kotlinx.coroutines.launch
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone

class MainActivity : ComponentActivity() {
    private var launchedConvIdState by mutableStateOf<Long?>(null)

    override fun onStart() {
        super.onStart()
        FuntimeRuntime.isAppInForeground = true
    }

    override fun onStop() {
        super.onStop()
        FuntimeRuntime.isAppInForeground = false
    }

    private fun extractConvId(intent: Intent?): Long? {
        if (intent == null) return null
        val direct = intent.getLongExtra(NotificationHelper.EXTRA_CONVERSATION_ID, -1L)
        if (direct > 0L) return direct
        return intent.getStringExtra("conversation_id")?.toLongOrNull()?.takeIf { it > 0L }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        extractConvId(intent)?.let { cid ->
            launchedConvIdState = cid
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        WindowCompat.setDecorFitsSystemWindows(window, false)

        NotificationHelper.ensureChannels(applicationContext)
        extractConvId(intent)?.let { cid ->
            launchedConvIdState = cid
        }

        val session = SessionStore(applicationContext)
        val api = FuntimeRuntime.getApi(applicationContext)
        val socket = FuntimeRuntime.getSocket(applicationContext)

        setContent {
            var isDark by remember { mutableStateOf(session.isDark) }
            var booting by remember { mutableStateOf(true) }
            var currentUser by remember { mutableStateOf<User?>(null) }
            var socketStatus by remember { mutableStateOf(FuntimeRuntime.socketStatus) }
            var conversations by remember { mutableStateOf<List<Conversation>>(emptyList()) }
            var activeConvId by remember { mutableStateOf<Long?>(null) }
            var profileOpen by remember { mutableStateOf(false) }
            var statusOpen by remember { mutableStateOf(false) }
            var groupSettingsOpen by remember { mutableStateOf(false) }
            var vaultOpen by remember { mutableStateOf(false) }
            var adminMembersOpen by remember { mutableStateOf(false) }

            val messagesByConv = remember { mutableStateMapOf<Long, List<Message>>() }
            val typingByConv = remember { mutableStateMapOf<Long, List<Long>>() }
            val scope = rememberCoroutineScope()

            fun performLogout() {
                val oldTok = session.token
                val baseUrl = api.baseUrl
                if (!oldTok.isNullOrBlank()) {
                    runCatching {
                        FirebaseMessaging.getInstance().token.addOnSuccessListener { fcmTok ->
                            if (!fcmTok.isNullOrBlank()) {
                                scope.launch {
                                    runCatching {
                                        FuntimeApi(baseUrl).apply { token = oldTok }.deletePushToken(fcmTok)
                                    }
                                }
                            }
                        }
                    }
                }
                FuntimeRuntime.disconnect()
                session.token = null
                session.userId = 0L
                api.token = null
                currentUser = null
                conversations = emptyList()
                activeConvId = null
                profileOpen = false
                statusOpen = false
                groupSettingsOpen = false
                vaultOpen = false
                adminMembersOpen = false
                messagesByConv.clear()
            }

            fun sortConversations(list: List<Conversation>): List<Conversation> {
                return list.sortedWith(
                    compareByDescending<Conversation> { it.isPinned }
                        .thenByDescending { parseIsoMillis(it.pinnedAt) ?: 0L }
                        .thenByDescending { parseIsoMillis(it.lastMessageAt ?: it.createdAt) ?: 0L }
                        .thenByDescending { it.id }
                )
            }

            val notificationPermLauncher = rememberLauncherForActivityResult(
                ActivityResultContracts.RequestPermission()
            ) {
                // Notification permission handled; FCM push & active WebSocket alerts use granted permission
            }

            fun requestPushPermissionAndStartService() {
                runCatching {
                    FirebaseMessaging.getInstance().token.addOnSuccessListener { fcmTok ->
                        if (!fcmTok.isNullOrBlank()) {
                            scope.launch { runCatching { api.registerPushToken("android", fcmTok) } }
                        }
                    }
                }
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    val granted = ContextCompat.checkSelfPermission(
                        applicationContext,
                        Manifest.permission.POST_NOTIFICATIONS
                    ) == PackageManager.PERMISSION_GRANTED
                    if (!granted) {
                        notificationPermLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
                    }
                }
            }

            fun reloadConversations() {
                scope.launch {
                    runCatching { api.listConversations() }
                        .onSuccess { conversations = sortConversations(it) }
                }
            }

            DisposableEffect(Unit) {
                val listener = object : SocketEvents {
                    override fun onStatus(status: SocketStatus) {
                        socketStatus = status
                    }

                    override fun onMessageCreated(msg: Message) {
                        val existing = messagesByConv[msg.conversationId].orEmpty()
                        val replaced = existing.indexOfFirst {
                            it.id == msg.id || (!msg.clientMsgId.isNullOrBlank() && it.clientMsgId == msg.clientMsgId)
                        }
                        messagesByConv[msg.conversationId] = if (replaced >= 0) {
                            existing.toMutableList().also { it[replaced] = msg }
                        } else {
                            existing + msg
                        }

                        val idx = conversations.indexOfFirst { it.id == msg.conversationId }
                        if (idx == -1) {
                            reloadConversations()
                        } else {
                            val cur = conversations[idx]
                            val me = currentUser
                            val unread = if (msg.conversationId != activeConvId && me != null && msg.senderId != me.id) {
                                cur.unreadCount + 1
                            } else {
                                cur.unreadCount
                            }
                            val updated = cur.copy(
                                lastMessage = msg,
                                lastMessageAt = msg.createdAt,
                                unreadCount = unread
                            )
                            conversations = sortConversations(listOf(updated) + conversations.filter { it.id != msg.conversationId })
                        }

                        // Active chat read receipts are emitted by LaunchedEffect(activeConvId, activeMessages.lastOrNull()?.id).
                    }

                    override fun onMessageUpdated(msg: Message) {
                        messagesByConv[msg.conversationId] = messagesByConv[msg.conversationId].orEmpty()
                            .map { if (it.id == msg.id) msg else it }
                        conversations = conversations.map { c ->
                            if (c.id == msg.conversationId && c.lastMessage?.id == msg.id) c.copy(lastMessage = msg) else c
                        }
                    }

                    override fun onMessageDeleted(conversationId: Long, messageIds: List<Long>) {
                        val del = messageIds.toSet()
                        messagesByConv[conversationId] = messagesByConv[conversationId].orEmpty()
                            .filterNot { it.id in del }
                    }

                    override fun onMessageRead(conversationId: Long, userId: Long, messageId: Long) {
                        conversations = conversations.map { c ->
                            if (c.id != conversationId) c else c.copy(
                                members = c.members.map { m ->
                                    if (m.userId == userId) m.copy(lastReadMessageId = maxOf(m.lastReadMessageId, messageId))
                                    else m
                                }
                            )
                        }
                    }

                    override fun onTyping(conversationId: Long, userId: Long, isTyping: Boolean) {
                        val cur = typingByConv[conversationId].orEmpty()
                        typingByConv[conversationId] = if (isTyping) {
                            if (userId in cur) cur else cur + userId
                        } else {
                            cur.filter { it != userId }
                        }
                    }

                    override fun onPresence(userId: Long, online: Boolean) {
                        conversations = conversations.map { c ->
                            val lastMs = parseIsoMillis(c.lastMessageAt) ?: 0L
                            val offlineIso = if (!online) {
                                val sdf = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US)
                                sdf.timeZone = TimeZone.getTimeZone("UTC")
                                sdf.format(Date(maxOf(System.currentTimeMillis(), lastMs)))
                            } else {
                                null
                            }
                            c.copy(
                                members = c.members.map { m ->
                                    if (m.userId == userId) {
                                        m.copy(online = online, lastSeenAt = offlineIso ?: m.lastSeenAt)
                                    } else m
                                }
                            )
                        }
                    }

                    override fun onConversationUpdated(conv: Conversation) {
                        val exists = conversations.any { it.id == conv.id }
                        conversations = if (exists) {
                            sortConversations(conversations.map { if (it.id == conv.id) conv.copy(isPinned = it.isPinned, pinnedAt = it.pinnedAt) else it })
                        } else {
                            sortConversations(listOf(conv) + conversations)
                        }
                    }

                    override fun onConversationRemoved(conversationId: Long) {
                        conversations = conversations.filterNot { it.id == conversationId }
                        if (activeConvId == conversationId) {
                            activeConvId = null
                            vaultOpen = false
                            groupSettingsOpen = false
                        }
                    }
                }
                FuntimeRuntime.addListener(listener)
                onDispose { FuntimeRuntime.removeListener(listener) }
            }

            LaunchedEffect(currentUser?.id, conversations) {
                val uid = currentUser?.id ?: return@LaunchedEffect
                FuntimeRuntime.currentUserId = uid
                session.userId = uid
                conversations.forEach { conv ->
                    FuntimeRuntime.conversationTitles[conv.id] = conv.displayTitle(uid)
                }
            }

            LaunchedEffect(activeConvId) {
                FuntimeRuntime.activeConversationId = activeConvId
                activeConvId?.let { cid ->
                    NotificationHelper.cancelConversationNotification(applicationContext, cid)
                }
            }

            LaunchedEffect(launchedConvIdState, currentUser?.id, conversations) {
                val targetCid = launchedConvIdState ?: return@LaunchedEffect
                if (currentUser == null) return@LaunchedEffect
                if (conversations.any { it.id == targetCid }) {
                    launchedConvIdState = null
                    profileOpen = false
                    statusOpen = false
                    groupSettingsOpen = false
                    vaultOpen = false
                    adminMembersOpen = false
                    activeConvId = targetCid
                } else {
                    // Conversation might be new or still loading — fetch it directly so notification never lands on empty screen.
                    runCatching { api.getConversation(targetCid) }
                        .onSuccess { fetched ->
                            conversations = sortConversations(listOf(fetched) + conversations.filter { it.id != fetched.id })
                            launchedConvIdState = null
                            profileOpen = false
                            statusOpen = false
                            groupSettingsOpen = false
                            vaultOpen = false
                            adminMembersOpen = false
                            activeConvId = targetCid
                        }
                }
            }

            LaunchedEffect(activeConvId, currentUser?.id) {
                val cid = activeConvId ?: return@LaunchedEffect
                if (currentUser == null) return@LaunchedEffect
                runCatching { api.listMessages(cid, 60) }
                    .onSuccess { msgs ->
                        messagesByConv[cid] = msgs
                        if (msgs.isNotEmpty()) {
                            runCatching { api.markRead(cid, msgs.last().id) }
                        }
                        conversations = conversations.map {
                            if (it.id == cid) it.copy(unreadCount = 0) else it
                        }
                    }
            }

            // Re-wire read acknowledgement cleanly via LaunchedEffect on latest message in active chat
            val activeConv = conversations.firstOrNull { it.id == activeConvId }
            val activeMessages = activeConvId?.let { messagesByConv[it].orEmpty() }.orEmpty()
            LaunchedEffect(activeConvId, activeMessages.lastOrNull()?.id) {
                val cid = activeConvId ?: return@LaunchedEffect
                val last = activeMessages.lastOrNull() ?: return@LaunchedEffect
                val me = currentUser ?: return@LaunchedEffect
                if (last.senderId != me.id) {
                    socket.sendMarkRead(cid, last.id)
                }
            }

            DisposableEffect(activeConvId, profileOpen, statusOpen, groupSettingsOpen, vaultOpen, adminMembersOpen) {
                val callback = object : OnBackPressedCallback(
                    activeConvId != null || profileOpen || statusOpen || groupSettingsOpen || vaultOpen || adminMembersOpen
                ) {
                    override fun handleOnBackPressed() {
                        when {
                            adminMembersOpen -> adminMembersOpen = false
                            profileOpen -> profileOpen = false
                            statusOpen -> statusOpen = false
                            groupSettingsOpen -> groupSettingsOpen = false
                            vaultOpen -> vaultOpen = false
                            else -> activeConvId = null
                        }
                    }
                }
                onBackPressedDispatcher.addCallback(callback)
                onDispose { callback.remove() }
            }

            LaunchedEffect(Unit) {
                val tok = session.token
                if (!tok.isNullOrBlank()) {
                    try {
                        val me = api.me()
                        currentUser = me
                        FuntimeRuntime.currentUserId = me.id
                        session.userId = me.id
                        FuntimeRuntime.ensureConnected(applicationContext)
                        requestPushPermissionAndStartService()
                        conversations = sortConversations(api.listConversations())
                    } catch (_: Exception) {
                        session.token = null
                        session.userId = 0L
                        api.token = null
                    }
                }
                booting = false
            }

            val topStatusOverride = when {
                !booting && currentUser == null -> {
                    if (isDark) Color(0xFF1E1B4B) else Color(0xFF4F46E5)
                }
                !booting && profileOpen -> {
                    if (isDark) Color(0xFF18242B) else Color(0xFFFFFFFF)
                }
                else -> null
            }

            FuntimeTheme(isDark = isDark, statusBarOverride = topStatusOverride) {
                val c = LocalFuntimeColors.current
                when {
                    booting -> {
                        Box(
                            modifier = Modifier.fillMaxSize().background(c.wallpaper),
                            contentAlignment = Alignment.Center
                        ) {
                            CircularProgressIndicator(color = c.accent)
                        }
                    }
                    currentUser == null -> {
                        AuthScreen(
                            api = api,
                            session = session,
                            onToggleTheme = { dark ->
                                isDark = dark
                                session.isDark = dark
                            },
                            onAuthenticated = { _, usr ->
                                currentUser = usr
                                FuntimeRuntime.currentUserId = usr.id
                                session.userId = usr.id
                                FuntimeRuntime.ensureConnected(applicationContext)
                                requestPushPermissionAndStartService()
                                reloadConversations()
                            }
                        )
                    }
                    adminMembersOpen && currentUser?.role == "admin" -> {
                        ManageMembersScreen(
                            api = api,
                            onBack = { adminMembersOpen = false }
                        )
                    }
                    profileOpen && currentUser != null && currentUser?.role != "member" -> {
                        ProfileScreen(
                            user = currentUser!!,
                            api = api,
                            onToggleTheme = { dark ->
                                isDark = dark
                                session.isDark = dark
                            },
                            onUserUpdated = { currentUser = it },
                            onOpenAdminMembers = { adminMembersOpen = true },
                            onLogout = { performLogout() },
                            onBack = { profileOpen = false }
                        )
                    }
                    statusOpen && currentUser != null && currentUser?.role != "member" -> {
                        StatusScreen(
                            currentUser = currentUser!!,
                            api = api,
                            onBack = { statusOpen = false }
                        )
                    }
                    groupSettingsOpen && activeConv != null -> {
                        GroupSettingsScreen(
                            currentUser = currentUser!!,
                            conversation = activeConv,
                            api = api,
                            onConversationUpdated = { updated ->
                                conversations = sortConversations(
                                    conversations.map { if (it.id == updated.id) updated else it }
                                )
                            },
                            onLeftOrDeleted = { cid ->
                                groupSettingsOpen = false
                                activeConvId = null
                                conversations = conversations.filterNot { it.id == cid }
                            },
                            onBack = { groupSettingsOpen = false }
                        )
                    }
                    vaultOpen && activeConv != null -> {
                        VaultScreen(
                            convId = activeConv.id,
                            chatTitle = activeConv.displayTitle(currentUser!!.id),
                            api = api,
                            onBack = { vaultOpen = false }
                        )
                    }
                    activeConv != null -> {
                        ChatScreen(
                            currentUser = currentUser!!,
                            conversation = activeConv,
                            allConversations = conversations,
                            messages = activeMessages,
                            typingUserIds = typingByConv[activeConv.id].orEmpty(),
                            api = api,
                            socket = socket,
                            onBack = {
                                vaultOpen = false
                                groupSettingsOpen = false
                                activeConvId = null
                            },
                            onOpenVault = { vaultOpen = true },
                            onOpenGroupSettings = { groupSettingsOpen = true },
                            onPinConversation = { pinned ->
                                val nowIso = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US).apply {
                                    timeZone = TimeZone.getTimeZone("UTC")
                                }.format(Date())
                                scope.launch {
                                    runCatching { api.pinConversation(activeConv.id, pinned) }.onSuccess {
                                        conversations = sortConversations(
                                            conversations.map {
                                                if (it.id == activeConv.id) {
                                                    it.copy(isPinned = pinned, pinnedAt = if (pinned) nowIso else null)
                                                } else it
                                            }
                                        )
                                    }
                                }
                            },
                            onDeleteConversation = {
                                val cid = activeConv.id
                                scope.launch {
                                    runCatching { api.deleteConversation(cid) }.onSuccess {
                                        conversations = conversations.filterNot { it.id == cid }
                                        messagesByConv.remove(cid)
                                        activeConvId = null
                                        vaultOpen = false
                                        groupSettingsOpen = false
                                    }
                                }
                            },
                            onOptimisticMessage = { opt ->
                                val cur = messagesByConv[opt.conversationId].orEmpty()
                                messagesByConv[opt.conversationId] = cur + opt
                            },
                            onMessageSent = { msg ->
                                val cur = messagesByConv[msg.conversationId].orEmpty()
                                val matchIdx = cur.indexOfFirst {
                                    it.id == msg.id || (!msg.clientMsgId.isNullOrBlank() && it.clientMsgId == msg.clientMsgId)
                                }
                                messagesByConv[msg.conversationId] = if (matchIdx >= 0) {
                                    cur.toMutableList().also { it[matchIdx] = msg }
                                } else {
                                    cur + msg
                                }
                                val idx = conversations.indexOfFirst { it.id == msg.conversationId }
                                if (idx != -1) {
                                    val updated = conversations[idx].copy(
                                        lastMessage = msg,
                                        lastMessageAt = msg.createdAt
                                    )
                                    conversations = listOf(updated) + conversations.filter { it.id != msg.conversationId }
                                }
                            },
                            onOptimisticFailed = { cid, clientMsgId ->
                                messagesByConv[cid] = messagesByConv[cid].orEmpty()
                                    .filterNot { it.clientMsgId == clientMsgId && it.id < 0 }
                            },
                            onMessageUpdated = { updated ->
                                messagesByConv[updated.conversationId] =
                                    messagesByConv[updated.conversationId].orEmpty()
                                        .map { if (it.id == updated.id) updated else it }
                            },
                            onMessagesDeleted = { cid, ids ->
                                val set = ids.toSet()
                                messagesByConv[cid] = messagesByConv[cid].orEmpty().filterNot { it.id in set }
                            }
                        )
                    }
                    else -> {
                        ConversationsScreen(
                            currentUser = currentUser!!,
                            conversations = conversations,
                            socketStatus = socketStatus,
                            api = api,
                            onToggleTheme = { dark ->
                                isDark = dark
                                session.isDark = dark
                            },
                            onOpenProfile = { profileOpen = true },
                            onOpenStatuses = { statusOpen = true },
                            onOpenAdminMembers = { adminMembersOpen = true },
                            onLogout = { performLogout() },
                            onPinConversation = { cid, pinned ->
                                val nowIso = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US).apply {
                                    timeZone = TimeZone.getTimeZone("UTC")
                                }.format(Date())
                                scope.launch {
                                    runCatching { api.pinConversation(cid, pinned) }.onSuccess {
                                        conversations = sortConversations(
                                            conversations.map {
                                                if (it.id == cid) {
                                                    it.copy(isPinned = pinned, pinnedAt = if (pinned) nowIso else null)
                                                } else it
                                            }
                                        )
                                    }
                                }
                            },
                            onDeleteConversation = { cid ->
                                scope.launch {
                                    runCatching { api.deleteConversation(cid) }.onSuccess {
                                        conversations = conversations.filterNot { it.id == cid }
                                        messagesByConv.remove(cid)
                                        if (activeConvId == cid) activeConvId = null
                                    }
                                }
                            },
                            onSelectConversation = { conv ->
                                vaultOpen = false
                                groupSettingsOpen = false
                                activeConvId = conv.id
                                scope.launch {
                                    runCatching { api.listMessages(conv.id, 60) }
                                        .onSuccess { msgs ->
                                            messagesByConv[conv.id] = msgs
                                            if (msgs.isNotEmpty()) {
                                                runCatching { api.markRead(conv.id, msgs.last().id) }
                                            }
                                            conversations = conversations.map {
                                                if (it.id == conv.id) it.copy(unreadCount = 0) else it
                                            }
                                        }
                                }
                            },
                            onConversationCreated = { conv ->
                                vaultOpen = false
                                groupSettingsOpen = false
                                conversations = sortConversations(listOf(conv) + conversations.filter { it.id != conv.id })
                                activeConvId = conv.id
                                scope.launch {
                                    runCatching { api.listMessages(conv.id, 60) }
                                        .onSuccess { messagesByConv[conv.id] = it }
                                }
                            }
                        )
                    }
                }
            }
        }
    }
}
