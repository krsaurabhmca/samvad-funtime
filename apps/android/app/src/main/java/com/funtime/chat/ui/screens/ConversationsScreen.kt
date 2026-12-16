package com.funtime.chat.ui.screens

import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.systemBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Chat
import androidx.compose.material.icons.filled.Campaign
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.DarkMode
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.DonutLarge
import androidx.compose.material.icons.filled.GroupAdd
import androidx.compose.material.icons.filled.LightMode
import androidx.compose.material.icons.filled.MoreVert
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.PushPin
import androidx.compose.material.icons.filled.Search
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CheckboxDefaults
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.FloatingActionButton
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import com.funtime.chat.data.FuntimeApi
import com.funtime.chat.model.Conversation
import com.funtime.chat.model.SocketStatus
import com.funtime.chat.model.User
import com.funtime.chat.model.displayTitle
import com.funtime.chat.model.formatTime
import com.funtime.chat.model.getReceiptStatus
import com.funtime.chat.model.peerMember
import com.funtime.chat.ui.components.AvatarView
import com.funtime.chat.ui.components.ReceiptTickIcon
import com.funtime.chat.ui.theme.LocalFuntimeColors
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlin.math.roundToInt

@OptIn(ExperimentalFoundationApi::class)
@Composable
fun ConversationsScreen(
    currentUser: User,
    conversations: List<Conversation>,
    socketStatus: SocketStatus,
    api: FuntimeApi,
    onToggleTheme: (Boolean) -> Unit,
    onOpenProfile: () -> Unit,
    onOpenStatuses: () -> Unit,
    onPinConversation: (Long, Boolean) -> Unit,
    onDeleteConversation: (Long) -> Unit,
    onSelectConversation: (Conversation) -> Unit,
    onConversationCreated: (Conversation) -> Unit
) {
    val c = LocalFuntimeColors.current
    val haptic = LocalHapticFeedback.current
    var search by remember { mutableStateOf("") }
    var kindFilter by remember { mutableStateOf("all") }
    var menuExpanded by remember { mutableStateOf(false) }
    var modalMode by remember { mutableStateOf<String?>(null) }
    var confirmDeleteConv by remember { mutableStateOf<Conversation?>(null) }
    var actionConv by remember { mutableStateOf<Conversation?>(null) }

    val filtered = remember(conversations, search, kindFilter, currentUser.id) {
        val q = search.trim().lowercase()
        conversations.filter { conv ->
            val kindOk = when (kindFilter) {
                "all" -> true
                "unread" -> conv.unreadCount > 0
                else -> conv.type == kindFilter
            }
            kindOk && (q.isEmpty() || conv.displayTitle(currentUser.id).lowercase().contains(q))
        }
    }

    val totalUnread = remember(conversations) { conversations.sumOf { it.unreadCount } }

    Scaffold(
        containerColor = c.surface,
        modifier = Modifier
            .fillMaxSize()
            .systemBarsPadding(),
        floatingActionButton = {
            FloatingActionButton(
                onClick = { modalMode = "direct" },
                containerColor = c.headerAccent,
                contentColor = Color.White,
                shape = RoundedCornerShape(16.dp)
            ) {
                Icon(Icons.AutoMirrored.Filled.Chat, contentDescription = "Start 1-to-1 Chat")
            }
        },
        bottomBar = {
            Surface(
                color = c.card,
                shadowElevation = 6.dp
            ) {
                Column(modifier = Modifier.fillMaxWidth()) {
                    HorizontalDivider(thickness = 0.6.dp, color = c.border)
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(64.dp)
                            .padding(horizontal = 12.dp),
                        horizontalArrangement = Arrangement.SpaceEvenly,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        // Tab 1: Chats (Active)
                        Column(
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.Center,
                            modifier = Modifier
                                .weight(1f)
                                .clickable { kindFilter = "all" }
                                .padding(vertical = 4.dp)
                        ) {
                            Box(contentAlignment = Alignment.TopEnd) {
                                Box(
                                    modifier = Modifier
                                        .clip(RoundedCornerShape(16.dp))
                                        .background(c.accentSoft)
                                        .padding(horizontal = 18.dp, vertical = 4.dp),
                                    contentAlignment = Alignment.Center
                                ) {
                                    Icon(
                                        Icons.AutoMirrored.Filled.Chat,
                                        contentDescription = "Chats",
                                        tint = c.accent,
                                        modifier = Modifier.size(20.dp)
                                    )
                                }
                                if (totalUnread > 0) {
                                    Box(
                                        modifier = Modifier
                                            .offset(x = 2.dp, y = (-2).dp)
                                            .clip(CircleShape)
                                            .background(c.unreadBadge)
                                            .padding(horizontal = 5.dp, vertical = 1.dp),
                                        contentAlignment = Alignment.Center
                                    ) {
                                        Text(
                                            text = if (totalUnread > 99) "99+" else totalUnread.toString(),
                                            color = if (c.isDark) Color(0xFF111B21) else Color.White,
                                            fontSize = 9.sp,
                                            fontWeight = FontWeight.Bold
                                        )
                                    }
                                }
                            }
                            Spacer(Modifier.height(2.dp))
                            Text("Chats", color = c.accent, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                        }

                        // Tab 2: Updates (Status)
                        Column(
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.Center,
                            modifier = Modifier
                                .weight(1f)
                                .clickable { onOpenStatuses() }
                                .padding(vertical = 4.dp)
                        ) {
                            Box(
                                modifier = Modifier
                                    .clip(RoundedCornerShape(16.dp))
                                    .padding(horizontal = 18.dp, vertical = 4.dp),
                                contentAlignment = Alignment.Center
                            ) {
                                Icon(
                                    Icons.Default.DonutLarge,
                                    contentDescription = "Updates",
                                    tint = c.textMuted,
                                    modifier = Modifier.size(20.dp)
                                )
                            }
                            Spacer(Modifier.height(2.dp))
                            Text("Updates", color = c.textMuted, fontSize = 11.sp, fontWeight = FontWeight.Medium)
                        }

                        // Tab 3: Profile / Settings
                        Column(
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.Center,
                            modifier = Modifier
                                .weight(1f)
                                .clickable { onOpenProfile() }
                                .padding(vertical = 4.dp)
                        ) {
                            Box(
                                modifier = Modifier
                                    .clip(RoundedCornerShape(16.dp))
                                    .padding(horizontal = 18.dp, vertical = 4.dp),
                                contentAlignment = Alignment.Center
                            ) {
                                AvatarView(
                                    label = currentUser.displayName,
                                    avatarPath = currentUser.avatarUrl,
                                    api = api,
                                    size = 22.dp
                                )
                            }
                            Spacer(Modifier.height(2.dp))
                            Text("Profile", color = c.textMuted, fontSize = 11.sp, fontWeight = FontWeight.Medium)
                        }
                    }
                }
            }
        }
    ) { innerPadding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
                .background(c.surface)
        ) {
            // WhatsApp Clean Header
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(c.headerBg)
                    .padding(start = 16.dp, end = 6.dp, top = 11.dp, bottom = 11.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Text(
                            text = "Samvad",
                            color = c.headerText,
                            fontSize = 21.sp,
                            fontWeight = FontWeight.Bold
                        )
                        val (dotColor, statusText) = when (socketStatus) {
                            SocketStatus.CONNECTED -> Color(0xFF4ADE80) to "Live"
                            SocketStatus.CONNECTING -> Color(0xFFFBBF24) to "Syncing"
                            SocketStatus.DISCONNECTED -> Color(0xFFF87171) to "Offline"
                        }
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(4.dp),
                            modifier = Modifier
                                .clip(RoundedCornerShape(12.dp))
                                .background(Color.White.copy(alpha = 0.14f))
                                .padding(horizontal = 7.dp, vertical = 2.dp)
                        ) {
                            Box(
                                modifier = Modifier
                                    .size(6.dp)
                                    .clip(CircleShape)
                                    .background(dotColor)
                            )
                            Text(statusText, color = Color.White, fontSize = 10.sp, fontWeight = FontWeight.SemiBold)
                        }
                    }
                }

                IconButton(onClick = { onToggleTheme(!c.isDark) }, modifier = Modifier.size(40.dp)) {
                    Icon(
                        if (c.isDark) Icons.Default.LightMode else Icons.Default.DarkMode,
                        contentDescription = "Theme",
                        tint = c.headerText,
                        modifier = Modifier.size(21.dp)
                    )
                }

                Box {
                    IconButton(onClick = { menuExpanded = true }, modifier = Modifier.size(40.dp)) {
                        Icon(
                            Icons.Default.MoreVert,
                            contentDescription = "Menu",
                            tint = c.headerText,
                            modifier = Modifier.size(22.dp)
                        )
                    }
                    DropdownMenu(
                        expanded = menuExpanded,
                        onDismissRequest = { menuExpanded = false },
                        containerColor = c.card
                    ) {
                        DropdownMenuItem(
                            text = { Text("New group", color = c.text) },
                            leadingIcon = { Icon(Icons.Default.GroupAdd, contentDescription = null, tint = c.accent) },
                            onClick = {
                                menuExpanded = false
                                modalMode = "group"
                            }
                        )
                        DropdownMenuItem(
                            text = { Text("New broadcast", color = c.text) },
                            leadingIcon = { Icon(Icons.Default.Campaign, contentDescription = null, tint = c.accent) },
                            onClick = {
                                menuExpanded = false
                                modalMode = "broadcast"
                            }
                        )
                        DropdownMenuItem(
                            text = { Text("Status updates", color = c.text) },
                            leadingIcon = { Icon(Icons.Default.DonutLarge, contentDescription = null, tint = c.accent) },
                            onClick = {
                                menuExpanded = false
                                onOpenStatuses()
                            }
                        )
                        DropdownMenuItem(
                            text = { Text("Profile & settings", color = c.text) },
                            leadingIcon = { Icon(Icons.Default.Person, contentDescription = null, tint = c.textMuted) },
                            onClick = {
                                menuExpanded = false
                                onOpenProfile()
                            }
                        )
                    }
                }
            }

            // Compact WhatsApp Search Pill & Filter Chips
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(c.card)
                    .padding(horizontal = 14.dp, vertical = 10.dp),
                verticalArrangement = Arrangement.spacedBy(9.dp)
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(42.dp)
                        .clip(RoundedCornerShape(22.dp))
                        .background(c.surfaceAlt)
                        .padding(horizontal = 14.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Icon(Icons.Default.Search, contentDescription = null, tint = c.textMuted, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.width(10.dp))
                    Box(modifier = Modifier.weight(1f), contentAlignment = Alignment.CenterStart) {
                        if (search.isEmpty()) {
                            Text(
                                text = "Search chats...",
                                color = c.textMuted,
                                fontSize = 14.sp,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                softWrap = false
                            )
                        }
                        BasicTextField(
                            value = search,
                            onValueChange = { search = it },
                            textStyle = TextStyle(color = c.text, fontSize = 14.sp),
                            cursorBrush = SolidColor(c.accent),
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth()
                        )
                    }
                    if (search.isNotEmpty()) {
                        Icon(
                            Icons.Default.Close,
                            contentDescription = "Clear",
                            tint = c.textMuted,
                            modifier = Modifier
                                .size(18.dp)
                                .clickable { search = "" }
                        )
                    }
                }

                Row(
                    horizontalArrangement = Arrangement.spacedBy(7.dp),
                    modifier = Modifier.horizontalScroll(rememberScrollState())
                ) {
                    listOf(
                        "all" to "All",
                        "unread" to "Unread",
                        "direct" to "1-to-1",
                        "group" to "Groups",
                        "broadcast" to "Broadcasts"
                    ).forEach { (key, label) ->
                        val selected = kindFilter == key
                        Box(
                            modifier = Modifier
                                .clip(RoundedCornerShape(20.dp))
                                .background(if (selected) c.accentSoft else c.surfaceAlt)
                                .clickable { kindFilter = key }
                                .padding(horizontal = 14.dp, vertical = 6.dp)
                        ) {
                            Text(
                                text = label,
                                fontSize = 12.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = if (selected) c.accent else c.textMuted
                            )
                        }
                    }
                }
            }
            HorizontalDivider(thickness = 0.6.dp, color = c.border)

            if (filtered.isEmpty()) {
                Box(modifier = Modifier.fillMaxSize().background(c.card), contentAlignment = Alignment.Center) {
                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        Icon(
                            Icons.AutoMirrored.Filled.Chat,
                            contentDescription = null,
                            tint = c.textMuted.copy(alpha = 0.35f),
                            modifier = Modifier.size(48.dp)
                        )
                        Spacer(Modifier.height(8.dp))
                        Text(
                            text = "No conversations found. Tap below to chat!",
                            color = c.textMuted,
                            fontSize = 13.sp
                        )
                    }
                }
            } else {
                LazyColumn(
                    modifier = Modifier
                        .fillMaxSize()
                        .background(c.card),
                    contentPadding = PaddingValues(bottom = 84.dp)
                ) {
                    items(filtered, key = { it.id }) { conv ->
                        val title = conv.displayTitle(currentUser.id)
                        val peer = conv.peerMember(currentUser.id)
                        val online = conv.type == "direct" && (peer?.online == true)
                        val last = conv.lastMessage
                        val avatarPath = if (conv.type == "direct") peer?.avatarUrl else conv.avatarUrl
                        val previewText = when {
                            last == null -> if (conv.type == "broadcast") "Broadcast (1-to-1)" else "No messages yet"
                            !last.body.isNullOrBlank() -> {
                                if (conv.type == "group") "${last.senderName}: ${last.body}" else last.body
                            }
                            last.type == "audio" -> {
                                if (conv.type == "group") "${last.senderName}: 🎤 Voice note" else "🎤 Voice note"
                            }
                            last.attachment != null -> {
                                if (conv.type == "group") "${last.senderName}: ${last.attachment.fileName}" else last.attachment.fileName
                            }
                            else -> "Attachment"
                        }

                        var dragX by remember(conv.id) { mutableFloatStateOf(0f) }

                        Column(modifier = Modifier.fillMaxWidth()) {
                            Box(modifier = Modifier.fillMaxWidth()) {
                                if (dragX > 12f) {
                                    Box(
                                        modifier = Modifier
                                            .matchParentSize()
                                            .background(c.accent)
                                            .padding(horizontal = 20.dp),
                                        contentAlignment = Alignment.CenterStart
                                    ) {
                                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                            Icon(Icons.Default.PushPin, contentDescription = null, tint = Color.White, modifier = Modifier.size(18.dp))
                                            Text(
                                                text = if (conv.isPinned) "Unpin" else "Pin",
                                                color = Color.White,
                                                fontWeight = FontWeight.Bold,
                                                fontSize = 13.sp
                                            )
                                        }
                                    }
                                } else if (dragX < -12f) {
                                    Box(
                                        modifier = Modifier
                                            .matchParentSize()
                                            .background(c.danger)
                                            .padding(horizontal = 20.dp),
                                        contentAlignment = Alignment.CenterEnd
                                    ) {
                                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                            Text("Delete", color = Color.White, fontWeight = FontWeight.Bold, fontSize = 13.sp)
                                            Icon(Icons.Default.Delete, contentDescription = null, tint = Color.White, modifier = Modifier.size(18.dp))
                                        }
                                    }
                                }

                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .offset { IntOffset(dragX.roundToInt(), 0) }
                                        .background(c.card)
                                        .pointerInput(conv.id, conv.isPinned) {
                                            detectHorizontalDragGestures(
                                                onDragEnd = {
                                                    if (dragX >= 95f) {
                                                        haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                                                        onPinConversation(conv.id, !conv.isPinned)
                                                    } else if (dragX <= -95f) {
                                                        haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                                                        confirmDeleteConv = conv
                                                    }
                                                    dragX = 0f
                                                },
                                                onDragCancel = { dragX = 0f }
                                            ) { _, dragAmount ->
                                                dragX = (dragX + dragAmount).coerceIn(-160f, 160f)
                                            }
                                        }
                                        .combinedClickable(
                                            onClick = { onSelectConversation(conv) },
                                            onLongClick = { actionConv = conv }
                                        )
                                        .padding(horizontal = 14.dp, vertical = 12.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(13.dp)
                                ) {
                                    AvatarView(
                                        label = title,
                                        avatarPath = avatarPath,
                                        api = api,
                                        size = 52.dp,
                                        isGroup = conv.type == "group" || conv.type == "broadcast",
                                        online = online
                                    )

                                    Column(modifier = Modifier.weight(1f)) {
                                        Row(
                                            modifier = Modifier.fillMaxWidth(),
                                            horizontalArrangement = Arrangement.SpaceBetween,
                                            verticalAlignment = Alignment.CenterVertically
                                        ) {
                                            Row(
                                                modifier = Modifier.weight(1f),
                                                verticalAlignment = Alignment.CenterVertically,
                                                horizontalArrangement = Arrangement.spacedBy(5.dp)
                                            ) {
                                                if (conv.type == "broadcast") {
                                                    Icon(
                                                        Icons.Default.Campaign,
                                                        contentDescription = null,
                                                        tint = c.accent,
                                                        modifier = Modifier.size(16.dp)
                                                    )
                                                }
                                                Text(
                                                    text = title,
                                                    color = c.text,
                                                    fontSize = 16.sp,
                                                    fontWeight = if (conv.unreadCount > 0) FontWeight.Bold else FontWeight.SemiBold,
                                                    maxLines = 1,
                                                    overflow = TextOverflow.Ellipsis
                                                )
                                            }
                                            Spacer(Modifier.width(6.dp))
                                            Text(
                                                text = formatTime(last?.createdAt ?: conv.lastMessageAt),
                                                color = if (conv.unreadCount > 0) c.unreadBadge else c.textMuted,
                                                fontSize = 11.sp,
                                                fontWeight = if (conv.unreadCount > 0) FontWeight.SemiBold else FontWeight.Normal
                                            )
                                        }

                                        Spacer(Modifier.height(3.dp))

                                        Row(
                                            modifier = Modifier.fillMaxWidth(),
                                            verticalAlignment = Alignment.CenterVertically
                                        ) {
                                            if (last != null && last.senderId == currentUser.id) {
                                                ReceiptTickIcon(
                                                    status = getReceiptStatus(last, conv, currentUser.id),
                                                    mutedColor = c.textMuted,
                                                    size = 15.dp
                                                )
                                                Spacer(Modifier.width(4.dp))
                                            }
                                            Text(
                                                text = previewText,
                                                color = if (conv.unreadCount > 0) c.text else c.textMuted,
                                                fontSize = 13.5.sp,
                                                fontWeight = if (conv.unreadCount > 0) FontWeight.Medium else FontWeight.Normal,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis,
                                                modifier = Modifier.weight(1f)
                                            )
                                            if (conv.isPinned) {
                                                Spacer(Modifier.width(6.dp))
                                                Icon(
                                                    Icons.Default.PushPin,
                                                    contentDescription = "Pinned",
                                                    tint = c.textMuted,
                                                    modifier = Modifier.size(14.dp)
                                                )
                                            }
                                            if (conv.unreadCount > 0) {
                                                Spacer(Modifier.width(6.dp))
                                                Box(
                                                    modifier = Modifier
                                                        .clip(CircleShape)
                                                        .background(c.unreadBadge)
                                                        .padding(horizontal = 7.dp, vertical = 2.dp),
                                                    contentAlignment = Alignment.Center
                                                ) {
                                                    Text(
                                                        text = conv.unreadCount.toString(),
                                                        color = if (c.isDark) Color(0xFF111B21) else Color.White,
                                                        fontSize = 11.sp,
                                                        fontWeight = FontWeight.Bold
                                                    )
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                            HorizontalDivider(
                                thickness = 0.5.dp,
                                color = c.border.copy(alpha = 0.55f),
                                modifier = Modifier.padding(start = 78.dp, end = 14.dp)
                            )
                        }
                    }
                }
            }
        }
    }

    actionConv?.let { conv ->
        AlertDialog(
            onDismissRequest = { actionConv = null },
            title = { Text(conv.displayTitle(currentUser.id)) },
            text = { Text("Choose an action for this chat.") },
            confirmButton = {
                TextButton(onClick = {
                    val target = conv
                    actionConv = null
                    onPinConversation(target.id, !target.isPinned)
                }) {
                    Text(if (conv.isPinned) "Unpin" else "Pin", color = c.accent, fontWeight = FontWeight.Bold)
                }
            },
            dismissButton = {
                TextButton(onClick = {
                    val target = conv
                    actionConv = null
                    confirmDeleteConv = target
                }) {
                    Text("Delete", color = c.danger, fontWeight = FontWeight.Bold)
                }
            }
        )
    }

    confirmDeleteConv?.let { conv ->
        AlertDialog(
            onDismissRequest = { confirmDeleteConv = null },
            title = { Text("Delete \"${conv.displayTitle(currentUser.id)}\"?") },
            text = {
                Text(
                    if (conv.type == "broadcast") {
                        "This deletes the broadcast list. Sent 1-to-1 messages stay in individual chats."
                    } else {
                        "This clears and removes this chat from your list."
                    }
                )
            },
            confirmButton = {
                TextButton(onClick = {
                    val targetId = conv.id
                    confirmDeleteConv = null
                    onDeleteConversation(targetId)
                }) {
                    Text("Delete", color = c.danger, fontWeight = FontWeight.Bold)
                }
            },
            dismissButton = {
                TextButton(onClick = { confirmDeleteConv = null }) { Text("Cancel") }
            }
        )
    }

    if (modalMode == "direct") {
        NewDirectDialog(
            api = api,
            onClose = { modalMode = null },
            onCreated = {
                modalMode = null
                onConversationCreated(it)
            }
        )
    } else if (modalMode == "group") {
        NewGroupDialog(
            api = api,
            onClose = { modalMode = null },
            onCreated = {
                modalMode = null
                onConversationCreated(it)
            }
        )
    } else if (modalMode == "broadcast") {
        NewBroadcastDialog(
            api = api,
            onClose = { modalMode = null },
            onCreated = {
                modalMode = null
                onConversationCreated(it)
            }
        )
    }
}

@Composable
private fun NewDirectDialog(
    api: FuntimeApi,
    onClose: () -> Unit,
    onCreated: (Conversation) -> Unit
) {
    val c = LocalFuntimeColors.current
    val scope = rememberCoroutineScope()
    var query by remember { mutableStateOf("") }
    var users by remember { mutableStateOf<List<User>>(emptyList()) }
    var loading by remember { mutableStateOf(false) }

    LaunchedEffect(query) {
        val trimmed = query.trim()
        if (trimmed.isEmpty()) {
            users = emptyList()
            loading = false
            return@LaunchedEffect
        }
        loading = true
        delay(220)
        try {
            users = api.searchUsers(trimmed, exact = true)
        } catch (_: Exception) {
            users = emptyList()
        } finally {
            loading = false
        }
    }

    Dialog(onDismissRequest = onClose, properties = DialogProperties(usePlatformDefaultWidth = false)) {
        Surface(
            modifier = Modifier
                .fillMaxWidth()
                .padding(16.dp),
            shape = RoundedCornerShape(18.dp),
            color = c.card
        ) {
            Column(modifier = Modifier.padding(18.dp)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text("Start 1-to-1 Chat", fontSize = 17.sp, fontWeight = FontWeight.Bold, color = c.text)
                    IconButton(onClick = onClose) {
                        Icon(Icons.Default.Close, contentDescription = "Close", tint = c.textMuted)
                    }
                }

                OutlinedTextField(
                    value = query,
                    onValueChange = { query = it },
                    placeholder = {
                        Text(
                            "Exact username or mobile...",
                            fontSize = 13.sp,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            softWrap = false
                        )
                    },
                    singleLine = true,
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier.fillMaxWidth()
                )

                Spacer(Modifier.height(10.dp))

                when {
                    query.trim().isEmpty() -> {
                        Text(
                            text = "Enter a complete username or mobile number to start a chat.",
                            color = c.textMuted,
                            fontSize = 12.sp,
                            modifier = Modifier.padding(vertical = 12.dp)
                        )
                    }
                    loading -> {
                        Text("Looking up user...", color = c.textMuted, fontSize = 12.sp, modifier = Modifier.padding(vertical = 12.dp))
                    }
                    users.isEmpty() -> {
                        Text(
                            text = "No user found with that exact username or mobile number.",
                            color = c.textMuted,
                            fontSize = 12.sp,
                            modifier = Modifier.padding(vertical = 12.dp)
                        )
                    }
                    else -> {
                        users.forEach { u ->
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(12.dp))
                                    .background(c.surfaceAlt)
                                    .clickable {
                                        scope.launch {
                                            runCatching { api.createOrGetDirect(u.id) }
                                                .onSuccess { onCreated(it) }
                                        }
                                    }
                                    .padding(12.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(10.dp)
                            ) {
                                AvatarView(label = u.displayName, avatarPath = u.avatarUrl, api = api, size = 38.dp)
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(u.displayName, color = c.text, fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
                                    Text("@${u.username}", color = c.textMuted, fontSize = 12.sp)
                                }
                                Text("Chat", color = c.accent, fontWeight = FontWeight.Bold, fontSize = 13.sp)
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun NewGroupDialog(
    api: FuntimeApi,
    onClose: () -> Unit,
    onCreated: (Conversation) -> Unit
) {
    val c = LocalFuntimeColors.current
    val scope = rememberCoroutineScope()
    var title by remember { mutableStateOf("") }
    var query by remember { mutableStateOf("") }
    var contacts by remember { mutableStateOf<List<User>>(emptyList()) }
    var exactResults by remember { mutableStateOf<List<User>>(emptyList()) }
    val selected = remember { mutableStateListOf<Long>() }
    var submitting by remember { mutableStateOf(false) }
    var errorMsg by remember { mutableStateOf<String?>(null) }

    LaunchedEffect(Unit) {
        runCatching { api.listContacts() }
            .onSuccess { contacts = it }
            .onFailure { errorMsg = it.message }
    }

    LaunchedEffect(query) {
        val trimmed = query.trim()
        if (trimmed.isEmpty()) {
            exactResults = emptyList()
            return@LaunchedEffect
        }
        delay(220)
        runCatching { api.searchUsers(trimmed, exact = true) }
            .onSuccess { exactResults = it }
            .onFailure { exactResults = emptyList() }
    }

    val displayUsers = remember(contacts, exactResults) {
        (exactResults + contacts).distinctBy { it.id }
    }

    Dialog(onDismissRequest = onClose, properties = DialogProperties(usePlatformDefaultWidth = false)) {
        Surface(
            modifier = Modifier
                .fillMaxWidth()
                .padding(16.dp),
            shape = RoundedCornerShape(18.dp),
            color = c.card
        ) {
            Column(modifier = Modifier.padding(18.dp)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text("New Group Chat", fontSize = 17.sp, fontWeight = FontWeight.Bold, color = c.text)
                    IconButton(onClick = onClose) {
                        Icon(Icons.Default.Close, contentDescription = "Close", tint = c.textMuted)
                    }
                }

                OutlinedTextField(
                    value = title,
                    onValueChange = { title = it },
                    label = { Text("Group Name", maxLines = 1, overflow = TextOverflow.Ellipsis, softWrap = false) },
                    singleLine = true,
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier.fillMaxWidth()
                )
                Spacer(Modifier.height(8.dp))
                OutlinedTextField(
                    value = query,
                    onValueChange = { query = it },
                    placeholder = {
                        Text(
                            "Exact username or mobile...",
                            fontSize = 13.sp,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            softWrap = false
                        )
                    },
                    singleLine = true,
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier.fillMaxWidth()
                )
                Spacer(Modifier.height(8.dp))
                Text("Chat Contacts", color = c.textMuted, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
                Spacer(Modifier.height(4.dp))

                LazyColumn(modifier = Modifier.heightIn(max = 210.dp)) {
                    if (displayUsers.isEmpty()) {
                        item {
                            Text(
                                text = "No contacts in your chat list yet. Enter an exact username above.",
                                color = c.textMuted,
                                fontSize = 12.sp,
                                modifier = Modifier.padding(vertical = 10.dp)
                            )
                        }
                    } else {
                        items(displayUsers, key = { it.id }) { u ->
                            val isSel = selected.contains(u.id)
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clickable {
                                        if (isSel) selected.remove(u.id) else selected.add(u.id)
                                    }
                                    .padding(vertical = 6.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                AvatarView(label = u.displayName, avatarPath = u.avatarUrl, api = api, size = 34.dp)
                                Spacer(Modifier.width(10.dp))
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(u.displayName, color = c.text, fontWeight = FontWeight.Medium, fontSize = 14.sp)
                                    Text("@${u.username}", color = c.textMuted, fontSize = 12.sp)
                                }
                                Checkbox(
                                    checked = isSel,
                                    onCheckedChange = {
                                        if (isSel) selected.remove(u.id) else selected.add(u.id)
                                    },
                                    colors = CheckboxDefaults.colors(checkedColor = c.accent)
                                )
                            }
                        }
                    }
                }

                errorMsg?.let {
                    Spacer(Modifier.height(6.dp))
                    Text(it, color = c.danger, fontSize = 12.sp)
                }

                Spacer(Modifier.height(10.dp))
                Button(
                    onClick = {
                        if (title.isBlank() || submitting) return@Button
                        submitting = true
                        errorMsg = null
                        scope.launch {
                            runCatching { api.createGroup(title.trim(), selected.toList()) }
                                .onSuccess { onCreated(it) }
                                .onFailure { errorMsg = it.message ?: "Failed to create group" }
                            submitting = false
                        }
                    },
                    enabled = title.isNotBlank() && !submitting,
                    colors = ButtonDefaults.buttonColors(containerColor = c.accent),
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text(
                        text = if (submitting) "Creating..." else "Create Group (${selected.size})",
                        color = Color.White,
                        fontWeight = FontWeight.Bold
                    )
                }
            }
        }
    }
}

@Composable
private fun NewBroadcastDialog(
    api: FuntimeApi,
    onClose: () -> Unit,
    onCreated: (Conversation) -> Unit
) {
    val c = LocalFuntimeColors.current
    val scope = rememberCoroutineScope()
    var title by remember { mutableStateOf("") }
    var query by remember { mutableStateOf("") }
    var contacts by remember { mutableStateOf<List<User>>(emptyList()) }
    var exactResults by remember { mutableStateOf<List<User>>(emptyList()) }
    val selected = remember { mutableStateListOf<Long>() }
    var submitting by remember { mutableStateOf(false) }
    var errorMsg by remember { mutableStateOf<String?>(null) }

    LaunchedEffect(Unit) {
        runCatching { api.listContacts() }
            .onSuccess { contacts = it }
            .onFailure { errorMsg = it.message }
    }

    LaunchedEffect(query) {
        val trimmed = query.trim()
        if (trimmed.isEmpty()) {
            exactResults = emptyList()
            return@LaunchedEffect
        }
        delay(220)
        runCatching { api.searchUsers(trimmed, exact = true) }
            .onSuccess { exactResults = it }
            .onFailure { exactResults = emptyList() }
    }

    val displayUsers = remember(contacts, exactResults) {
        (exactResults + contacts).distinctBy { it.id }
    }

    Dialog(onDismissRequest = onClose, properties = DialogProperties(usePlatformDefaultWidth = false)) {
        Surface(
            modifier = Modifier
                .fillMaxWidth()
                .padding(16.dp),
            shape = RoundedCornerShape(18.dp),
            color = c.card
        ) {
            Column(modifier = Modifier.padding(18.dp)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text("New Broadcast List", fontSize = 17.sp, fontWeight = FontWeight.Bold, color = c.text)
                    IconButton(onClick = onClose) {
                        Icon(Icons.Default.Close, contentDescription = "Close", tint = c.textMuted)
                    }
                }
                Text("Messages send individually 1-to-1 to each recipient.", color = c.textMuted, fontSize = 12.sp)
                Spacer(Modifier.height(8.dp))

                OutlinedTextField(
                    value = title,
                    onValueChange = { title = it },
                    label = { Text("Broadcast Name", maxLines = 1, overflow = TextOverflow.Ellipsis, softWrap = false) },
                    singleLine = true,
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier.fillMaxWidth()
                )
                Spacer(Modifier.height(8.dp))
                OutlinedTextField(
                    value = query,
                    onValueChange = { query = it },
                    placeholder = {
                        Text(
                            "Exact username or mobile...",
                            fontSize = 13.sp,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            softWrap = false
                        )
                    },
                    singleLine = true,
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier.fillMaxWidth()
                )
                Spacer(Modifier.height(8.dp))

                LazyColumn(modifier = Modifier.heightIn(max = 210.dp)) {
                    if (displayUsers.isEmpty()) {
                        item {
                            Text(
                                text = "No contacts in your chat list yet.",
                                color = c.textMuted,
                                fontSize = 12.sp,
                                modifier = Modifier.padding(vertical = 10.dp)
                            )
                        }
                    } else {
                        items(displayUsers, key = { it.id }) { u ->
                            val isSel = selected.contains(u.id)
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clickable {
                                        if (isSel) selected.remove(u.id) else selected.add(u.id)
                                    }
                                    .padding(vertical = 6.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                AvatarView(label = u.displayName, avatarPath = u.avatarUrl, api = api, size = 34.dp)
                                Spacer(Modifier.width(10.dp))
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(u.displayName, color = c.text, fontWeight = FontWeight.Medium, fontSize = 14.sp)
                                    Text("@${u.username}", color = c.textMuted, fontSize = 12.sp)
                                }
                                Checkbox(
                                    checked = isSel,
                                    onCheckedChange = {
                                        if (isSel) selected.remove(u.id) else selected.add(u.id)
                                    },
                                    colors = CheckboxDefaults.colors(checkedColor = c.accent)
                                )
                            }
                        }
                    }
                }

                errorMsg?.let {
                    Spacer(Modifier.height(6.dp))
                    Text(it, color = c.danger, fontSize = 12.sp)
                }

                Spacer(Modifier.height(10.dp))
                Button(
                    onClick = {
                        if (title.isBlank() || submitting) return@Button
                        submitting = true
                        errorMsg = null
                        scope.launch {
                            runCatching { api.createBroadcast(title.trim(), selected.toList()) }
                                .onSuccess { onCreated(it) }
                                .onFailure { errorMsg = it.message ?: "Failed to create broadcast" }
                            submitting = false
                        }
                    },
                    enabled = title.isNotBlank() && !submitting,
                    colors = ButtonDefaults.buttonColors(containerColor = c.accent),
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text(
                        text = if (submitting) "Creating..." else "Create Broadcast (${selected.size})",
                        color = Color.White,
                        fontWeight = FontWeight.Bold
                    )
                }
            }
        }
    }
}
