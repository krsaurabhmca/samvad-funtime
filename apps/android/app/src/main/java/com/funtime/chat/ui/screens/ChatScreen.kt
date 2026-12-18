package com.funtime.chat.ui.screens

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.BitmapFactory
import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.Forward
import androidx.compose.material.icons.automirrored.filled.Reply
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material.icons.filled.AttachFile
import androidx.compose.material.icons.filled.CameraAlt
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.CheckBox
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Description
import androidx.compose.material.icons.filled.Download
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.FolderOpen
import androidx.compose.material.icons.filled.Image
import androidx.compose.material.icons.filled.KeyboardArrowDown
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material.icons.filled.MoreVert
import androidx.compose.material.icons.filled.PictureAsPdf
import androidx.compose.material.icons.filled.PushPin
import androidx.compose.material.icons.filled.Tune
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CheckboxDefaults
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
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
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.core.content.ContextCompat
import com.funtime.chat.data.FuntimeApi
import com.funtime.chat.data.FuntimeSocket
import com.funtime.chat.model.Attachment
import com.funtime.chat.model.Conversation
import com.funtime.chat.model.Message
import com.funtime.chat.model.ReplyPreview
import com.funtime.chat.model.User
import com.funtime.chat.model.displayTitle
import com.funtime.chat.model.extractFirstUrl
import com.funtime.chat.model.formatFileSize
import com.funtime.chat.model.formatTime
import com.funtime.chat.model.getReceiptStatus
import com.funtime.chat.model.isAudioAttachment
import com.funtime.chat.model.isImageAttachment
import com.funtime.chat.model.isPdfAttachment
import com.funtime.chat.model.makeClientMsgId
import com.funtime.chat.model.parseIsoMillis
import com.funtime.chat.model.peerMember
import com.funtime.chat.ui.components.AvatarView
import com.funtime.chat.ui.components.ImageLightboxDialog
import com.funtime.chat.ui.components.LinkPreviewCardView
import com.funtime.chat.ui.components.NetworkImage
import com.funtime.chat.ui.components.PdfPreviewDialog
import com.funtime.chat.ui.components.PickedFile
import com.funtime.chat.ui.components.ReceiptTickIcon
import com.funtime.chat.ui.components.VoiceNoteBubble
import com.funtime.chat.ui.components.VoiceNoteRecorder
import com.funtime.chat.ui.components.compressCameraImage
import com.funtime.chat.ui.components.createCameraCaptureFile
import com.funtime.chat.ui.components.formatDurationSeconds
import com.funtime.chat.ui.components.readPickedFile
import com.funtime.chat.ui.theme.LocalFuntimeColors
import com.funtime.chat.ui.theme.bottomImeAndNavPadding
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import kotlin.math.roundToInt

@OptIn(ExperimentalFoundationApi::class)
@Composable
fun ChatScreen(
    currentUser: User,
    conversation: Conversation,
    allConversations: List<Conversation>,
    messages: List<Message>,
    typingUserIds: List<Long>,
    api: FuntimeApi,
    socket: FuntimeSocket,
    onBack: () -> Unit,
    onOpenVault: () -> Unit,
    onOpenGroupSettings: () -> Unit = {},
    onPinConversation: (Boolean) -> Unit = {},
    onDeleteConversation: () -> Unit = {},
    onOptimisticMessage: (Message) -> Unit,
    onMessageSent: (Message) -> Unit,
    onOptimisticFailed: (Long, String) -> Unit,
    onMessageUpdated: (Message) -> Unit,
    onMessagesDeleted: (Long, List<Long>) -> Unit
) {
    val c = LocalFuntimeColors.current
    val context = LocalContext.current
    val haptic = LocalHapticFeedback.current
    val scope = rememberCoroutineScope()
    val listState = rememberLazyListState()

    var text by remember(conversation.id) { mutableStateOf("") }
    var editingMsg by remember(conversation.id) { mutableStateOf<Message?>(null) }
    var replyingTo by remember(conversation.id) { mutableStateOf<Message?>(null) }
    var highlightedMsgId by remember(conversation.id) { mutableStateOf<Long?>(null) }
    var selectMode by remember(conversation.id) { mutableStateOf(false) }
    val selectedIds = remember(conversation.id) { mutableStateListOf<Long>() }
    var actionMsg by remember(conversation.id) { mutableStateOf<Message?>(null) }
    var confirmDeleteIds by remember(conversation.id) { mutableStateOf<List<Long>?>(null) }
    var forwardIds by remember(conversation.id) { mutableStateOf<List<Long>?>(null) }
    var pendingFiles by remember(conversation.id) { mutableStateOf<List<PickedFile>>(emptyList()) }
    var pendingCaption by remember(conversation.id) { mutableStateOf("") }
    var attachMenuOpen by remember(conversation.id) { mutableStateOf(false) }
    var headerMenuOpen by remember(conversation.id) { mutableStateOf(false) }
    var confirmDeleteChat by remember(conversation.id) { mutableStateOf(false) }
    var uploadPct by remember(conversation.id) { mutableStateOf<Int?>(null) }
    var uploadName by remember(conversation.id) { mutableStateOf("") }
    var errorMsg by remember(conversation.id) { mutableStateOf<String?>(null) }
    var dismissedDraftUrl by remember(conversation.id) { mutableStateOf<String?>(null) }

    var previewImage by remember { mutableStateOf<Attachment?>(null) }
    var previewPdf by remember { mutableStateOf<Attachment?>(null) }
    var typingJob by remember { mutableStateOf<Job?>(null) }
    var cameraTempFile by remember { mutableStateOf<File?>(null) }

    val recorder = remember { VoiceNoteRecorder(context) }
    var isRecording by remember(conversation.id) { mutableStateOf(false) }
    var recordSeconds by remember(conversation.id) { mutableIntStateOf(0) }

    DisposableEffect(conversation.id) {
        onDispose {
            recorder.cancel()
            isRecording = false
        }
    }

    LaunchedEffect(isRecording) {
        if (isRecording) {
            recordSeconds = 0
            while (isRecording) {
                delay(1000)
                recordSeconds += 1
            }
        } else {
            recordSeconds = 0
        }
    }

    LaunchedEffect(highlightedMsgId) {
        if (highlightedMsgId != null) {
            delay(1600)
            highlightedMsgId = null
        }
    }

    fun jumpToMessage(targetId: Long) {
        val targetIdx = messages.indexOfFirst { it.id == targetId }
        if (targetIdx >= 0) {
            scope.launch {
                listState.animateScrollToItem(targetIdx)
                highlightedMsgId = targetId
            }
        }
    }

    val title = conversation.displayTitle(currentUser.id)
    val peer = conversation.peerMember(currentUser.id)
    val isRestrictedMember = currentUser.role == "member"
    val isGroupAdmin = conversation.members.firstOrNull { it.userId == currentUser.id }?.role == "admin"
    val typingNames = typingUserIds
        .filter { it != currentUser.id }
        .map { uid -> conversation.members.firstOrNull { it.userId == uid }?.displayName ?: "Someone" }
    val draftUrl = extractFirstUrl(text)

    val showScrollDown by remember(messages.size) {
        derivedStateOf {
            messages.isNotEmpty() &&
                listState.firstVisibleItemIndex + listState.layoutInfo.visibleItemsInfo.size < messages.size - 1
        }
    }

    LaunchedEffect(messages.size, conversation.id) {
        if (messages.isNotEmpty() && editingMsg == null) {
            listState.animateScrollToItem(messages.size - 1)
        }
    }

    fun addPickedFiles(list: List<PickedFile>) {
        if (list.isEmpty()) return
        if (pendingFiles.isEmpty() && pendingCaption.isBlank()) {
            pendingCaption = text.trim()
        }
        pendingFiles = pendingFiles + list
    }

    val filePicker = rememberLauncherForActivityResult(ActivityResultContracts.GetMultipleContents()) { uris: List<Uri> ->
        if (uris.isEmpty()) return@rememberLauncherForActivityResult
        attachMenuOpen = false
        scope.launch {
            val loaded = uris.mapNotNull { readPickedFile(context, it) }
            addPickedFiles(loaded)
        }
    }

    val photoPicker = rememberLauncherForActivityResult(ActivityResultContracts.GetMultipleContents()) { uris: List<Uri> ->
        if (uris.isEmpty()) return@rememberLauncherForActivityResult
        attachMenuOpen = false
        scope.launch {
            val loaded = uris.mapNotNull { readPickedFile(context, it) }
            addPickedFiles(loaded)
        }
    }

    val cameraLauncher = rememberLauncherForActivityResult(ActivityResultContracts.TakePicture()) { ok: Boolean ->
        val file = cameraTempFile
        cameraTempFile = null
        attachMenuOpen = false
        if (!ok || file == null) {
            file?.delete()
            return@rememberLauncherForActivityResult
        }
        scope.launch {
            val picked = compressCameraImage(file)
            if (picked != null) {
                addPickedFiles(listOf(picked))
            }
        }
    }

    fun startVoiceRecording() {
        attachMenuOpen = false
        runCatching {
            recorder.start()
            isRecording = true
        }.onFailure {
            isRecording = false
            errorMsg = "Microphone unavailable on this device"
        }
    }

    val audioPermissionLauncher = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted) {
            startVoiceRecording()
        } else {
            errorMsg = "Microphone permission is required for voice notes"
        }
    }

    fun onMicPressed() {
        val granted = ContextCompat.checkSelfPermission(
            context,
            Manifest.permission.RECORD_AUDIO
        ) == PackageManager.PERMISSION_GRANTED
        if (granted) {
            startVoiceRecording()
        } else {
            audioPermissionLauncher.launch(Manifest.permission.RECORD_AUDIO)
        }
    }

    fun sendVoiceNote() {
        val bytes = recorder.stopAndReadBytes()
        isRecording = false
        if (bytes == null || bytes.isEmpty()) {
            errorMsg = "Voice note was empty"
            return
        }
        val replyTarget = replyingTo
        replyingTo = null
        val fileName = "voice_note_${System.currentTimeMillis()}.m4a"
        uploadName = "Voice note"
        uploadPct = 0
        scope.launch {
            try {
                val sent = api.uploadDocument(
                    convId = conversation.id,
                    fileName = fileName,
                    mimeType = "audio/mp4",
                    bytes = bytes,
                    caption = null,
                    clientMsgId = makeClientMsgId(),
                    onProgress = { pct -> uploadPct = pct },
                    replyToId = replyTarget?.id
                )
                onMessageSent(sent)
            } catch (e: Exception) {
                errorMsg = e.message ?: "Voice note upload failed"
            } finally {
                uploadPct = null
            }
        }
    }

    fun launchDirectCamera() {
        attachMenuOpen = false
        runCatching {
            val (uri, file) = createCameraCaptureFile(context)
            cameraTempFile = file
            cameraLauncher.launch(uri)
        }.onFailure {
            errorMsg = "Camera unavailable on this device"
        }
    }

    fun sendOrUpdate() {
        val trimmed = text.trim()
        val editing = editingMsg
        if (editing != null) {
            if (editing.type == "text" && trimmed.isEmpty()) return
            scope.launch {
                try {
                    val updated = api.editMessage(editing.id, trimmed)
                    onMessageUpdated(updated)
                    editingMsg = null
                    text = ""
                } catch (e: Exception) {
                    errorMsg = e.message ?: "Failed to edit message"
                }
            }
            return
        }
        if (trimmed.isEmpty()) return
        val replyTarget = replyingTo
        val cid = makeClientMsgId()
        val nowIso = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US).apply {
            timeZone = TimeZone.getTimeZone("UTC")
        }.format(Date())

        val optimistic = Message(
            id = -System.nanoTime(),
            conversationId = conversation.id,
            senderId = currentUser.id,
            senderUsername = currentUser.username,
            senderName = currentUser.displayName,
            clientMsgId = cid,
            type = "text",
            body = trimmed,
            replyToId = replyTarget?.id,
            replyTo = replyTarget?.let {
                ReplyPreview(
                    id = it.id,
                    senderId = it.senderId,
                    senderName = it.senderName,
                    senderUsername = it.senderUsername,
                    type = it.type,
                    body = it.body,
                    attachmentName = it.attachment?.fileName
                )
            },
            createdAt = nowIso
        )

        text = ""
        replyingTo = null
        dismissedDraftUrl = null
        attachMenuOpen = false
        socket.sendTypingStop(conversation.id)
        onOptimisticMessage(optimistic)

        scope.launch {
            try {
                val sent = api.sendMessage(conversation.id, trimmed, cid, replyToId = replyTarget?.id)
                onMessageSent(sent)
            } catch (e: Exception) {
                onOptimisticFailed(conversation.id, cid)
                errorMsg = e.message ?: "Failed to send message"
            }
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .statusBarsPadding()
            .bottomImeAndNavPadding()
            .background(c.wallpaper)
    ) {
        // Compact Top Header
        if (selectMode) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(c.headerBg)
                    .padding(horizontal = 4.dp, vertical = 6.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                IconButton(onClick = {
                    selectMode = false
                    selectedIds.clear()
                }) {
                    Icon(Icons.Default.Close, contentDescription = "Cancel", tint = c.headerText)
                }
                Text(
                    text = "${selectedIds.size} selected",
                    color = c.headerText,
                    fontWeight = FontWeight.Bold,
                    fontSize = 15.sp,
                    modifier = Modifier.weight(1f)
                )
                IconButton(
                    enabled = selectedIds.isNotEmpty(),
                    onClick = { forwardIds = selectedIds.toList() }
                ) {
                    Icon(Icons.AutoMirrored.Filled.Forward, contentDescription = "Forward", tint = c.headerText)
                }
                val deletableSelected = remember(selectedIds.toList(), messages) {
                    val nowMs = System.currentTimeMillis()
                    selectedIds.filter { sid ->
                        val msg = messages.firstOrNull { it.id == sid } ?: return@filter false
                        val owned = msg.senderId == currentUser.id || isGroupAdmin
                        val ms = parseIsoMillis(msg.createdAt)
                        val within10 = ms == null || (nowMs - ms) <= 10L * 60L * 1000L
                        owned && within10
                    }
                }
                IconButton(
                    enabled = deletableSelected.isNotEmpty(),
                    onClick = { confirmDeleteIds = deletableSelected }
                ) {
                    Icon(
                        Icons.Default.Delete,
                        contentDescription = "Delete",
                        tint = if (deletableSelected.isNotEmpty()) c.headerText else c.headerText.copy(alpha = 0.35f)
                    )
                }
            }
        } else {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(c.headerBg)
                    .padding(horizontal = 4.dp, vertical = 6.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                IconButton(onClick = onBack, modifier = Modifier.size(38.dp)) {
                    Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Back", tint = c.headerText, modifier = Modifier.size(21.dp))
                }
                AvatarView(
                    label = title,
                    avatarPath = if (conversation.type == "direct") peer?.avatarUrl else conversation.avatarUrl,
                    api = api,
                    size = 36.dp,
                    isGroup = conversation.type == "group" || conversation.type == "broadcast",
                    online = conversation.type == "direct" && (peer?.online == true)
                )
                Spacer(Modifier.width(8.dp))
                Column(
                    modifier = Modifier
                        .weight(1f)
                        .clickable(enabled = !isRestrictedMember && (conversation.type == "group" || conversation.type == "broadcast")) {
                            onOpenGroupSettings()
                        }
                ) {
                    Text(
                        text = title,
                        color = c.headerText,
                        fontSize = 15.sp,
                        fontWeight = FontWeight.Bold,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                    val subtitle = when {
                        typingNames.isNotEmpty() -> "${typingNames.joinToString(", ")} typing..."
                        conversation.type == "broadcast" -> if (isRestrictedMember) "Broadcast" else "${conversation.members.count { it.userId != currentUser.id }} recipients · 1-to-1"
                        conversation.type == "group" -> if (isRestrictedMember) "Group chat" else "${conversation.members.size} members"
                        peer?.online == true -> "Online"
                        else -> "@${peer?.username ?: "user"}"
                    }
                    Text(
                        text = subtitle,
                        color = if (typingNames.isNotEmpty() || peer?.online == true) {
                            Color(0xFFA7F3D0)
                        } else {
                            c.headerText.copy(alpha = 0.8f)
                        },
                        fontSize = 11.sp,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
                if (!isRestrictedMember) {
                    IconButton(onClick = { onOpenVault() }, modifier = Modifier.size(36.dp)) {
                        Icon(
                            Icons.Default.FolderOpen,
                            contentDescription = "Documents",
                            tint = c.headerText,
                            modifier = Modifier.size(20.dp)
                        )
                    }
                }
                Box {
                    IconButton(onClick = { headerMenuOpen = true }, modifier = Modifier.size(36.dp)) {
                        Icon(Icons.Default.MoreVert, contentDescription = "Menu", tint = c.headerText, modifier = Modifier.size(20.dp))
                    }
                    DropdownMenu(
                        expanded = headerMenuOpen,
                        onDismissRequest = { headerMenuOpen = false },
                        containerColor = c.card
                    ) {
                        if (!isRestrictedMember && (conversation.type == "group" || conversation.type == "broadcast")) {
                            DropdownMenuItem(
                                text = {
                                    Text(
                                        if (conversation.type == "broadcast") "Broadcast info" else "Group info",
                                        color = c.text
                                    )
                                },
                                leadingIcon = { Icon(Icons.Default.Tune, contentDescription = null, tint = c.accent) },
                                onClick = {
                                    headerMenuOpen = false
                                    onOpenGroupSettings()
                                }
                            )
                        }
                        DropdownMenuItem(
                            text = { Text("Select messages", color = c.text) },
                            leadingIcon = { Icon(Icons.Default.CheckBox, contentDescription = null, tint = c.textMuted) },
                            onClick = {
                                headerMenuOpen = false
                                selectMode = true
                            }
                        )
                        if (!isRestrictedMember) {
                            DropdownMenuItem(
                                text = { Text("Documents", color = c.text) },
                                leadingIcon = { Icon(Icons.Default.FolderOpen, contentDescription = null, tint = c.accent) },
                                onClick = {
                                    headerMenuOpen = false
                                    onOpenVault()
                                }
                            )
                            DropdownMenuItem(
                                text = { Text(if (conversation.isPinned) "Unpin chat" else "Pin chat", color = c.text) },
                                leadingIcon = { Icon(Icons.Default.PushPin, contentDescription = null, tint = c.textMuted) },
                                onClick = {
                                    headerMenuOpen = false
                                    onPinConversation(!conversation.isPinned)
                                }
                            )
                            DropdownMenuItem(
                                text = { Text("Delete chat", color = c.danger) },
                                leadingIcon = { Icon(Icons.Default.Delete, contentDescription = null, tint = c.danger) },
                                onClick = {
                                    headerMenuOpen = false
                                    confirmDeleteChat = true
                                }
                            )
                        }
                    }
                }
            }
        }

        // Messages Feed + Scroll-to-Bottom Chip
        Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
            LazyColumn(
                state = listState,
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(horizontal = 8.dp, vertical = 8.dp),
                verticalArrangement = Arrangement.spacedBy(1.5.dp)
            ) {
                itemsIndexed(
                    items = messages,
                    key = { _, m -> m.clientMsgId ?: m.id.toString() }
                ) { idx, m ->
                    val mine = m.senderId == currentUser.id
                    val isPending = m.id < 0
                    val prevSameSender = idx > 0 && messages[idx - 1].senderId == m.senderId
                    val att = m.attachment
                    val isImg = att != null && isImageAttachment(att.mimeType, att.fileName)
                    val isPdf = att != null && isPdfAttachment(att.mimeType, att.fileName)
                    val isAudio = att != null && (m.type == "audio" || isAudioAttachment(att.mimeType, att.fileName))
                    val isSelected = selectedIds.contains(m.id)
                    val isHighlighted = highlightedMsgId == m.id
                    val bubbleBg = if (mine) c.bubbleMine else c.bubbleOther
                    val txtColor = if (mine) c.bubbleMineText else c.bubbleOtherText
                    val mutedColor = if (mine) c.bubbleMineMuted else c.textMuted
                    val msgUrl = extractFirstUrl(m.body)

                    var dragOffsetX by remember(m.clientMsgId ?: m.id) { mutableFloatStateOf(0f) }
                    var swipeTriggered by remember(m.clientMsgId ?: m.id) { mutableStateOf(false) }

                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(top = if (prevSameSender) 1.dp else 5.dp)
                            .clip(RoundedCornerShape(10.dp))
                            .background(
                                when {
                                    isSelected -> c.accent.copy(alpha = 0.14f)
                                    isHighlighted -> c.accent.copy(alpha = 0.22f)
                                    else -> Color.Transparent
                                }
                            )
                            .pointerInput(m.id, selectMode, isPending) {
                                if (selectMode || isPending || m.type == "system") return@pointerInput
                                detectHorizontalDragGestures(
                                    onDragEnd = {
                                        dragOffsetX = 0f
                                        swipeTriggered = false
                                    },
                                    onDragCancel = {
                                        dragOffsetX = 0f
                                        swipeTriggered = false
                                    }
                                ) { _, dragAmount ->
                                    val next = (dragOffsetX + dragAmount).coerceIn(0f, 170f)
                                    dragOffsetX = next
                                    if (!swipeTriggered && next >= 96f) {
                                        swipeTriggered = true
                                        haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                                        replyingTo = m
                                        editingMsg = null
                                    }
                                }
                            }
                    ) {
                        if (dragOffsetX > 18f) {
                            Box(
                                modifier = Modifier
                                    .align(Alignment.CenterStart)
                                    .padding(start = 8.dp)
                                    .size(30.dp)
                                    .clip(CircleShape)
                                    .background(c.accent.copy(alpha = 0.16f)),
                                contentAlignment = Alignment.Center
                            ) {
                                Icon(
                                    imageVector = Icons.AutoMirrored.Filled.Reply,
                                    contentDescription = "Reply",
                                    tint = c.accent,
                                    modifier = Modifier.size(17.dp)
                                )
                            }
                        }

                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .offset { IntOffset(dragOffsetX.roundToInt(), 0) }
                                .combinedClickable(
                                    onClick = {
                                        if (selectMode && !isPending) {
                                            if (isSelected) selectedIds.remove(m.id) else selectedIds.add(m.id)
                                        }
                                    },
                                    onLongClick = {
                                        if (!selectMode && !isPending) actionMsg = m
                                    }
                                )
                                .padding(vertical = 1.dp),
                            horizontalArrangement = if (mine) Arrangement.End else Arrangement.Start,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                        if (selectMode && !mine) {
                            Checkbox(
                                checked = isSelected,
                                onCheckedChange = {
                                    if (isSelected) selectedIds.remove(m.id) else selectedIds.add(m.id)
                                },
                                colors = CheckboxDefaults.colors(checkedColor = c.accent)
                            )
                        }

                        Surface(
                            shape = RoundedCornerShape(
                                topStart = 14.dp,
                                topEnd = 14.dp,
                                bottomStart = if (mine) 14.dp else 4.dp,
                                bottomEnd = if (mine) 4.dp else 14.dp
                            ),
                            color = bubbleBg,
                            shadowElevation = 0.6.dp,
                            modifier = Modifier.widthIn(min = 72.dp, max = 304.dp)
                        ) {
                            Column(modifier = Modifier.padding(horizontal = 9.dp, vertical = 6.dp)) {
                                if (m.forwardedFromId != null) {
                                    Text(
                                        text = "Forwarded",
                                        fontSize = 10.sp,
                                        fontStyle = FontStyle.Italic,
                                        color = mutedColor
                                    )
                                }
                                if (!mine && conversation.type == "group" && !prevSameSender) {
                                    Text(
                                        text = m.senderName,
                                        fontSize = 11.sp,
                                        fontWeight = FontWeight.Bold,
                                        color = c.accent
                                    )
                                }

                                m.replyTo?.let { rt ->
                                    val quoteText = when {
                                        !rt.body.isNullOrBlank() -> rt.body
                                        rt.type == "audio" -> "🎤 Voice note"
                                        !rt.attachmentName.isNullOrBlank() -> "📎 ${rt.attachmentName}"
                                        else -> "Message"
                                    }
                                    Row(
                                        modifier = Modifier
                                            .padding(bottom = 4.dp)
                                            .fillMaxWidth()
                                            .height(IntrinsicSize.Min)
                                            .clip(RoundedCornerShape(8.dp))
                                            .background(
                                                if (c.isDark) Color.Black.copy(alpha = 0.24f)
                                                else Color.Black.copy(alpha = 0.06f)
                                            )
                                            .clickable { jumpToMessage(rt.id) }
                                    ) {
                                        Box(
                                            modifier = Modifier
                                                .width(3.dp)
                                                .fillMaxHeight()
                                                .background(c.accent)
                                        )
                                        Column(modifier = Modifier.padding(horizontal = 8.dp, vertical = 5.dp)) {
                                            Text(
                                                text = if (rt.senderId == currentUser.id) "You" else rt.senderName,
                                                fontSize = 11.sp,
                                                fontWeight = FontWeight.Bold,
                                                color = c.accent,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis
                                            )
                                            Text(
                                                text = quoteText,
                                                fontSize = 12.sp,
                                                color = mutedColor,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis
                                            )
                                        }
                                    }
                                }

                                if (att != null && isAudio) {
                                    VoiceNoteBubble(
                                        api = api,
                                        attachment = att,
                                        isMine = mine,
                                        modifier = Modifier.padding(bottom = 2.dp)
                                    )
                                } else if (att != null && isImg) {
                                    Box(
                                        modifier = Modifier
                                            .padding(bottom = 3.dp)
                                            .fillMaxWidth()
                                            .height(175.dp)
                                            .clip(RoundedCornerShape(10.dp))
                                            .clickable {
                                                if (selectMode) {
                                                    if (isSelected) selectedIds.remove(m.id) else selectedIds.add(m.id)
                                                } else {
                                                    previewImage = att
                                                }
                                            }
                                    ) {
                                        NetworkImage(
                                            url = api.getDocumentUrl(att.id),
                                            api = api,
                                            contentDescription = att.fileName,
                                            modifier = Modifier.fillMaxSize(),
                                            contentScale = ContentScale.Crop
                                        )
                                    }
                                } else if (att != null) {
                                    Row(
                                        modifier = Modifier
                                            .padding(bottom = 3.dp)
                                            .fillMaxWidth()
                                            .clip(RoundedCornerShape(9.dp))
                                            .background(if (c.isDark) Color.Black.copy(alpha = 0.22f) else Color.Black.copy(alpha = 0.05f))
                                            .clickable {
                                                if (selectMode) {
                                                    if (isSelected) selectedIds.remove(m.id) else selectedIds.add(m.id)
                                                } else if (isPdf) {
                                                    previewPdf = att
                                                } else {
                                                    runCatching {
                                                        context.startActivity(
                                                            Intent(Intent.ACTION_VIEW, Uri.parse(api.getDocumentUrl(att.id, true)))
                                                        )
                                                    }
                                                }
                                            }
                                            .padding(7.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                                    ) {
                                        Icon(
                                            imageVector = if (isPdf) Icons.Default.PictureAsPdf else Icons.Default.Description,
                                            contentDescription = null,
                                            tint = if (isPdf) Color(0xFFE11D48) else c.accent,
                                            modifier = Modifier.size(20.dp)
                                        )
                                        Column(modifier = Modifier.weight(1f)) {
                                            Text(
                                                text = att.fileName,
                                                color = txtColor,
                                                fontSize = 12.sp,
                                                fontWeight = FontWeight.SemiBold,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis
                                            )
                                            Text(
                                                text = "${formatFileSize(att.sizeBytes)}${if (isPdf) " · PDF · Tap to view" else ""}",
                                                color = mutedColor,
                                                fontSize = 10.sp
                                            )
                                        }
                                        IconButton(
                                            onClick = {
                                                runCatching {
                                                    context.startActivity(
                                                        Intent(Intent.ACTION_VIEW, Uri.parse(api.getDocumentUrl(att.id, true)))
                                                    )
                                                }
                                            },
                                            modifier = Modifier.size(26.dp)
                                        ) {
                                            Icon(Icons.Default.Download, contentDescription = "Download", tint = mutedColor, modifier = Modifier.size(16.dp))
                                        }
                                    }
                                }

                                if (!m.body.isNullOrBlank()) {
                                    Text(
                                        text = m.body,
                                        color = txtColor,
                                        fontSize = 14.sp,
                                        lineHeight = 18.sp
                                    )
                                }

                                if (msgUrl != null) {
                                    LinkPreviewCardView(url = msgUrl, mine = mine, api = api)
                                }

                                Row(
                                    modifier = Modifier
                                        .align(Alignment.End)
                                        .padding(top = 2.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(3.dp)
                                ) {
                                    if (m.editedAt != null) {
                                        Text("edited", color = mutedColor, fontSize = 9.sp, fontStyle = FontStyle.Italic)
                                    }
                                    Text(formatTime(m.createdAt), color = mutedColor, fontSize = 10.sp)
                                    if (mine) {
                                        ReceiptTickIcon(
                                            status = getReceiptStatus(m, conversation, currentUser.id),
                                            mutedColor = mutedColor,
                                            size = 14.dp,
                                            isPending = isPending
                                        )
                                    }
                                }
                            }
                        }

                        if (selectMode && mine) {
                            Checkbox(
                                checked = isSelected,
                                onCheckedChange = {
                                    if (isSelected) selectedIds.remove(m.id) else selectedIds.add(m.id)
                                },
                                colors = CheckboxDefaults.colors(checkedColor = c.accent)
                            )
                        }
                        }
                    }
                }
            }

            if (showScrollDown) {
                Surface(
                    shape = CircleShape,
                    color = c.card,
                    shadowElevation = 4.dp,
                    modifier = Modifier
                        .align(Alignment.BottomEnd)
                        .padding(12.dp)
                        .size(38.dp)
                        .clickable {
                            scope.launch {
                                if (messages.isNotEmpty()) listState.animateScrollToItem(messages.size - 1)
                            }
                        }
                ) {
                    Box(contentAlignment = Alignment.Center) {
                        Icon(Icons.Default.KeyboardArrowDown, contentDescription = "Scroll down", tint = c.text)
                    }
                }
            }
        }

        // Upload Progress / Error / Draft Link Preview / Edit Banner
        uploadPct?.let { pct ->
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(c.card)
                    .padding(horizontal = 12.dp, vertical = 5.dp)
            ) {
                Text("Sending $uploadName ($pct%)", color = c.textMuted, fontSize = 11.sp)
                Spacer(Modifier.height(3.dp))
                LinearProgressIndicator(
                    progress = { pct / 100f },
                    color = c.accent,
                    modifier = Modifier.fillMaxWidth()
                )
            }
        }

        errorMsg?.let { err ->
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(c.danger.copy(alpha = 0.12f))
                    .padding(horizontal = 12.dp, vertical = 5.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(err, color = c.danger, fontSize = 11.sp, modifier = Modifier.weight(1f))
                IconButton(onClick = { errorMsg = null }, modifier = Modifier.size(22.dp)) {
                    Icon(Icons.Default.Close, contentDescription = "Dismiss", tint = c.danger, modifier = Modifier.size(16.dp))
                }
            }
        }

        if (editingMsg == null && draftUrl != null && draftUrl != dismissedDraftUrl) {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(c.card)
                    .padding(horizontal = 10.dp, vertical = 5.dp)
            ) {
                LinkPreviewCardView(
                    url = draftUrl,
                    mine = false,
                    api = api,
                    onDismiss = { dismissedDraftUrl = draftUrl }
                )
            }
        }

        replyingTo?.let { rp ->
            val rpSummary = when {
                !rp.body.isNullOrBlank() -> rp.body
                rp.type == "audio" -> "🎤 Voice note"
                rp.attachment != null -> "📎 ${rp.attachment.fileName}"
                else -> "Message"
            }
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(c.surfaceAlt)
                    .padding(horizontal = 10.dp, vertical = 6.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Box(
                    modifier = Modifier
                        .width(3.dp)
                        .height(30.dp)
                        .background(c.accent)
                )
                Spacer(Modifier.width(8.dp))
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = if (rp.senderId == currentUser.id) "Replying to yourself" else "Replying to ${rp.senderName}",
                        color = c.accent,
                        fontWeight = FontWeight.Bold,
                        fontSize = 11.sp
                    )
                    Text(
                        text = rpSummary,
                        color = c.textMuted,
                        fontSize = 11.sp,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
                IconButton(
                    onClick = { replyingTo = null },
                    modifier = Modifier.size(28.dp)
                ) {
                    Icon(Icons.Default.Close, contentDescription = "Cancel reply", tint = c.textMuted, modifier = Modifier.size(16.dp))
                }
            }
        }

        editingMsg?.let { em ->
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(c.surfaceAlt)
                    .padding(horizontal = 10.dp, vertical = 6.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Icon(Icons.Default.Edit, contentDescription = null, tint = c.accent, modifier = Modifier.size(15.dp))
                Spacer(Modifier.width(8.dp))
                Column(modifier = Modifier.weight(1f)) {
                    Text("Editing", color = c.accent, fontWeight = FontWeight.Bold, fontSize = 11.sp)
                    Text(em.body ?: em.attachment?.fileName.orEmpty(), color = c.textMuted, fontSize = 11.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
                IconButton(
                    onClick = {
                        editingMsg = null
                        text = ""
                    },
                    modifier = Modifier.size(28.dp)
                ) {
                    Icon(Icons.Default.Close, contentDescription = "Cancel", tint = c.textMuted, modifier = Modifier.size(16.dp))
                }
            }
        }

        // Quick Attachment Tray (Camera / Photo / Document)
        AnimatedVisibility(visible = attachMenuOpen && editingMsg == null && !isRecording) {
            Surface(
                shape = RoundedCornerShape(16.dp),
                color = c.card,
                shadowElevation = 4.dp,
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 10.dp, vertical = 4.dp)
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(vertical = 10.dp, horizontal = 8.dp),
                    horizontalArrangement = Arrangement.SpaceEvenly
                ) {
                    QuickAttachOption(
                        icon = Icons.Default.CameraAlt,
                        label = "Camera",
                        color = Color(0xFFE11D48),
                        onClick = { launchDirectCamera() }
                    )
                    QuickAttachOption(
                        icon = Icons.Default.Image,
                        label = "Photos",
                        color = Color(0xFF0284C7),
                        onClick = { photoPicker.launch("image/*") }
                    )
                    QuickAttachOption(
                        icon = Icons.Default.PictureAsPdf,
                        label = "Files",
                        color = c.accent,
                        onClick = { filePicker.launch("*/*") }
                    )
                }
            }
        }

        // Ultra-Compact Floating Pill Composer with Direct Camera, Multi-File Attachment & Voice Notes
        val adminPostLocked = conversation.type == "group" && conversation.onlyAdminsPost && !isGroupAdmin
        if (adminPostLocked) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(c.surfaceAlt)
                    .padding(horizontal = 14.dp, vertical = 12.dp),
                horizontalArrangement = Arrangement.Center,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Icon(Icons.Default.Lock, contentDescription = null, tint = c.textMuted, modifier = Modifier.size(15.dp))
                Spacer(Modifier.width(6.dp))
                Text(
                    text = "Only group admins can send messages",
                    color = c.textMuted,
                    fontSize = 12.sp,
                    fontWeight = FontWeight.Medium
                )
            }
        } else Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 8.dp, vertical = 6.dp),
            verticalAlignment = Alignment.Bottom,
            horizontalArrangement = Arrangement.spacedBy(6.dp)
        ) {
            if (isRecording) {
                Surface(
                    shape = RoundedCornerShape(24.dp),
                    color = c.card,
                    shadowElevation = 1.5.dp,
                    modifier = Modifier.weight(1f)
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 12.dp, vertical = 9.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            Box(
                                modifier = Modifier
                                    .size(10.dp)
                                    .clip(CircleShape)
                                    .background(Color(0xFFEF4444))
                            )
                            Text(
                                text = formatDurationSeconds(recordSeconds),
                                color = Color(0xFFEF4444),
                                fontWeight = FontWeight.Bold,
                                fontSize = 14.sp
                            )
                            Text(
                                text = "Recording voice note...",
                                color = c.textMuted,
                                fontSize = 13.sp
                            )
                        }
                        Text(
                            text = "Cancel",
                            color = c.danger,
                            fontWeight = FontWeight.SemiBold,
                            fontSize = 13.sp,
                            modifier = Modifier
                                .clip(RoundedCornerShape(8.dp))
                                .clickable {
                                    recorder.cancel()
                                    isRecording = false
                                }
                                .padding(horizontal = 6.dp, vertical = 2.dp)
                        )
                    }
                }

                Box(
                    modifier = Modifier
                        .size(42.dp)
                        .clip(CircleShape)
                        .background(c.accent)
                        .clickable { sendVoiceNote() },
                    contentAlignment = Alignment.Center
                ) {
                    Icon(
                        imageVector = Icons.AutoMirrored.Filled.Send,
                        contentDescription = "Send voice note",
                        tint = Color.White,
                        modifier = Modifier.size(19.dp)
                    )
                }
            } else {
                Surface(
                    shape = RoundedCornerShape(24.dp),
                    color = c.card,
                    shadowElevation = 1.5.dp,
                    modifier = Modifier.weight(1f)
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 6.dp, vertical = 4.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        if (editingMsg == null) {
                            IconButton(
                                onClick = { attachMenuOpen = !attachMenuOpen },
                                modifier = Modifier.size(34.dp)
                            ) {
                                Icon(
                                    imageVector = if (attachMenuOpen) Icons.Default.Close else Icons.Default.AttachFile,
                                    contentDescription = "Attach",
                                    tint = if (attachMenuOpen) c.accent else c.textMuted,
                                    modifier = Modifier.size(20.dp)
                                )
                            }
                        } else {
                            Spacer(Modifier.width(8.dp))
                        }

                        Box(
                            modifier = Modifier
                                .weight(1f)
                                .heightIn(min = 24.dp)
                                .padding(vertical = 6.dp, horizontal = 4.dp),
                            contentAlignment = Alignment.CenterStart
                        ) {
                            if (text.isEmpty()) {
                                Text(
                                    text = if (editingMsg != null) "Edit message..." else "Message",
                                    color = c.textMuted,
                                    fontSize = 15.sp,
                                    lineHeight = 20.sp,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                    softWrap = false
                                )
                            }
                            BasicTextField(
                                value = text,
                                onValueChange = { valNext ->
                                    text = valNext
                                    if (editingMsg == null) {
                                        socket.sendTypingStart(conversation.id)
                                        typingJob?.cancel()
                                        typingJob = scope.launch {
                                            delay(1500)
                                            socket.sendTypingStop(conversation.id)
                                        }
                                    }
                                },
                                textStyle = TextStyle(color = c.text, fontSize = 15.sp, lineHeight = 20.sp),
                                cursorBrush = SolidColor(c.accent),
                                maxLines = 5,
                                modifier = Modifier.fillMaxWidth()
                            )
                        }

                        if (editingMsg == null) {
                            IconButton(
                                onClick = { launchDirectCamera() },
                                modifier = Modifier.size(34.dp)
                            ) {
                                Icon(
                                    imageVector = Icons.Default.CameraAlt,
                                    contentDescription = "Direct Camera",
                                    tint = c.textMuted,
                                    modifier = Modifier.size(20.dp)
                                )
                            }
                        }
                    }
                }

                val showSendButton = text.isNotBlank() || editingMsg != null
                Box(
                    modifier = Modifier
                        .size(42.dp)
                        .clip(CircleShape)
                        .background(c.accent)
                        .clickable {
                            if (showSendButton) sendOrUpdate() else onMicPressed()
                        },
                    contentAlignment = Alignment.Center
                ) {
                    Icon(
                        imageVector = when {
                            editingMsg != null -> Icons.Default.Check
                            showSendButton -> Icons.AutoMirrored.Filled.Send
                            else -> Icons.Filled.Mic
                        },
                        contentDescription = if (showSendButton) "Send" else "Record voice note",
                        tint = Color.White,
                        modifier = Modifier.size(19.dp)
                    )
                }
            }
        }
    }

    // Docked Bottom Message Action Sheet (no floating popup)
    actionMsg?.let { m ->
        BackHandler { actionMsg = null }
        val mine = m.senderId == currentUser.id
        val createdMs = parseIsoMillis(m.createdAt)
        val within10Min = createdMs == null || (System.currentTimeMillis() - createdMs) <= 10L * 60L * 1000L
        val canEdit = mine && m.type != "system" && m.type != "audio" && within10Min
        val canDelete = (mine || isGroupAdmin) && within10Min
        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(Color.Black.copy(alpha = 0.45f))
                .clickable { actionMsg = null },
            contentAlignment = Alignment.BottomCenter
        ) {
            Surface(
                shape = RoundedCornerShape(topStart = 20.dp, topEnd = 20.dp),
                color = c.card,
                shadowElevation = 10.dp,
                modifier = Modifier
                    .fillMaxWidth()
                    .bottomImeAndNavPadding()
                    .clickable(enabled = false) {}
            ) {
                Column(modifier = Modifier.padding(horizontal = 18.dp, vertical = 14.dp)) {
                    Box(
                        modifier = Modifier
                            .align(Alignment.CenterHorizontally)
                            .width(38.dp)
                            .height(4.dp)
                            .clip(RoundedCornerShape(999.dp))
                            .background(c.border)
                    )
                    Spacer(Modifier.height(12.dp))
                    Text("Message Actions", fontWeight = FontWeight.Bold, fontSize = 15.sp, color = c.text)
                    Spacer(Modifier.height(8.dp))
                    if (m.type != "system") {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(10.dp))
                                .clickable {
                                    replyingTo = m
                                    editingMsg = null
                                    actionMsg = null
                                }
                                .padding(horizontal = 6.dp, vertical = 11.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(12.dp)
                        ) {
                            Icon(Icons.AutoMirrored.Filled.Reply, contentDescription = null, tint = c.accent, modifier = Modifier.size(20.dp))
                            Text("Reply", color = c.text, fontSize = 15.sp)
                        }
                    }
                    if (canEdit) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(10.dp))
                                .clickable {
                                    editingMsg = m
                                    replyingTo = null
                                    text = m.body.orEmpty()
                                    actionMsg = null
                                }
                                .padding(horizontal = 6.dp, vertical = 11.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(12.dp)
                        ) {
                            Icon(Icons.Default.Edit, contentDescription = null, tint = c.text, modifier = Modifier.size(20.dp))
                            Text("Edit", color = c.text, fontSize = 15.sp)
                        }
                    }
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(10.dp))
                            .clickable {
                                forwardIds = listOf(m.id)
                                actionMsg = null
                            }
                            .padding(horizontal = 6.dp, vertical = 11.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        Icon(Icons.AutoMirrored.Filled.Forward, contentDescription = null, tint = c.text, modifier = Modifier.size(20.dp))
                        Text("Forward", color = c.text, fontSize = 15.sp)
                    }
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(10.dp))
                            .clickable {
                                selectMode = true
                                if (!selectedIds.contains(m.id)) selectedIds.add(m.id)
                                actionMsg = null
                            }
                            .padding(horizontal = 6.dp, vertical = 11.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        Icon(Icons.Default.CheckBox, contentDescription = null, tint = c.text, modifier = Modifier.size(20.dp))
                        Text("Select Multiple", color = c.text, fontSize = 15.sp)
                    }
                    if (canDelete) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(10.dp))
                                .clickable {
                                    confirmDeleteIds = listOf(m.id)
                                    actionMsg = null
                                }
                                .padding(horizontal = 6.dp, vertical = 11.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(12.dp)
                        ) {
                            Icon(Icons.Default.Delete, contentDescription = null, tint = c.danger, modifier = Modifier.size(20.dp))
                            Text("Delete", color = c.danger, fontSize = 15.sp)
                        }
                    }
                }
            }
        }
    }

    // Confirm Delete Dialog
    confirmDeleteIds?.let { ids ->
        AlertDialog(
            onDismissRequest = { confirmDeleteIds = null },
            title = { Text(if (ids.size > 1) "Delete ${ids.size} messages?" else "Delete message?") },
            text = { Text("This action cannot be undone.") },
            confirmButton = {
                TextButton(onClick = {
                    val toDel = ids
                    confirmDeleteIds = null
                    scope.launch {
                        try {
                            if (toDel.size == 1) api.deleteMessage(toDel.first())
                            else api.deleteMessages(conversation.id, toDel)
                            onMessagesDeleted(conversation.id, toDel)
                            selectMode = false
                            selectedIds.clear()
                        } catch (e: Exception) {
                            errorMsg = e.message ?: "Delete failed"
                        }
                    }
                }) {
                    Text("Delete", color = c.danger, fontWeight = FontWeight.Bold)
                }
            },
            dismissButton = {
                TextButton(onClick = { confirmDeleteIds = null }) { Text("Cancel") }
            }
        )
    }

    // Full-Screen Multi-File / Camera Photo Composer
    if (pendingFiles.isNotEmpty()) {
        BackHandler {
            pendingFiles = emptyList()
            pendingCaption = ""
        }
        Column(
            modifier = Modifier
                .fillMaxSize()
                .statusBarsPadding()
                .bottomImeAndNavPadding()
                .background(c.surface)
        ) {
            ScreenTopBar(
                title = if (pendingFiles.size == 1 && isImageAttachment(pendingFiles.first().mimeType, pendingFiles.first().name)) {
                    "Send Photo"
                } else {
                    "Send ${pendingFiles.size} file${if (pendingFiles.size > 1) "s" else ""}"
                },
                subtitle = title,
                onBack = {
                    pendingFiles = emptyList()
                    pendingCaption = ""
                },
                trailing = {
                    TextButton(onClick = { filePicker.launch("*/*") }) {
                        Text("+ Add", color = Color.White, fontWeight = FontWeight.Bold)
                    }
                }
            )

            Box(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth()
                    .padding(16.dp),
                contentAlignment = Alignment.Center
            ) {
                if (pendingFiles.size == 1) {
                    val file = pendingFiles.first()
                    val isImg = isImageAttachment(file.mimeType, file.name)
                    var previewBmp by remember(file) { mutableStateOf<androidx.compose.ui.graphics.ImageBitmap?>(null) }

                    LaunchedEffect(file) {
                        if (isImg) {
                            previewBmp = withContext(Dispatchers.Default) {
                                val opts = BitmapFactory.Options().apply { inJustDecodeBounds = true }
                                BitmapFactory.decodeByteArray(file.bytes, 0, file.bytes.size, opts)
                                var sample = 1
                                while (opts.outWidth / sample > 900 || opts.outHeight / sample > 900) sample *= 2
                                BitmapFactory.decodeByteArray(
                                    file.bytes,
                                    0,
                                    file.bytes.size,
                                    BitmapFactory.Options().apply { inSampleSize = sample }
                                )?.asImageBitmap()
                            }
                        }
                    }

                    if (previewBmp != null) {
                        Image(
                            bitmap = previewBmp!!,
                            contentDescription = file.name,
                            modifier = Modifier
                                .fillMaxSize()
                                .clip(RoundedCornerShape(16.dp)),
                            contentScale = ContentScale.Fit
                        )
                    } else {
                        Surface(
                            shape = RoundedCornerShape(16.dp),
                            color = c.card,
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(12.dp),
                                modifier = Modifier.padding(18.dp)
                            ) {
                                Icon(
                                    if (isPdfAttachment(file.mimeType, file.name)) Icons.Default.PictureAsPdf else Icons.Default.Description,
                                    contentDescription = null,
                                    tint = if (isPdfAttachment(file.mimeType, file.name)) Color(0xFFE11D48) else c.accent,
                                    modifier = Modifier.size(36.dp)
                                )
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(file.name, fontWeight = FontWeight.Bold, fontSize = 15.sp, color = c.text, maxLines = 2, overflow = TextOverflow.Ellipsis)
                                    Text(formatFileSize(file.bytes.size.toLong()), color = c.textMuted, fontSize = 12.sp)
                                }
                            }
                        }
                    }
                } else {
                    LazyColumn(
                        modifier = Modifier.fillMaxSize(),
                        verticalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        itemsIndexed(pendingFiles) { idx, file ->
                            val isImg = isImageAttachment(file.mimeType, file.name)
                            var thumb by remember(file) { mutableStateOf<androidx.compose.ui.graphics.ImageBitmap?>(null) }
                            LaunchedEffect(file) {
                                if (isImg) {
                                    thumb = withContext(Dispatchers.Default) {
                                        val opts = BitmapFactory.Options().apply { inJustDecodeBounds = true }
                                        BitmapFactory.decodeByteArray(file.bytes, 0, file.bytes.size, opts)
                                        var sample = 1
                                        while (opts.outWidth / sample > 240 || opts.outHeight / sample > 240) sample *= 2
                                        BitmapFactory.decodeByteArray(
                                            file.bytes,
                                            0,
                                            file.bytes.size,
                                            BitmapFactory.Options().apply { inSampleSize = sample }
                                        )?.asImageBitmap()
                                    }
                                }
                            }
                            Surface(shape = RoundedCornerShape(14.dp), color = c.card) {
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(10.dp)
                                ) {
                                    if (thumb != null) {
                                        Image(
                                            bitmap = thumb!!,
                                            contentDescription = file.name,
                                            modifier = Modifier
                                                .size(48.dp)
                                                .clip(RoundedCornerShape(10.dp)),
                                            contentScale = ContentScale.Crop
                                        )
                                    } else {
                                        Icon(
                                            if (isPdfAttachment(file.mimeType, file.name)) Icons.Default.PictureAsPdf else Icons.Default.Description,
                                            contentDescription = null,
                                            tint = if (isPdfAttachment(file.mimeType, file.name)) Color(0xFFE11D48) else c.accent,
                                            modifier = Modifier.size(32.dp)
                                        )
                                    }
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(file.name, fontWeight = FontWeight.SemiBold, fontSize = 13.sp, color = c.text, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                        Text(formatFileSize(file.bytes.size.toLong()), color = c.textMuted, fontSize = 11.sp)
                                    }
                                    IconButton(
                                        onClick = {
                                            pendingFiles = pendingFiles.filterIndexed { i, _ -> i != idx }
                                        },
                                        modifier = Modifier.size(32.dp)
                                    ) {
                                        Icon(Icons.Default.Close, contentDescription = "Remove", tint = c.textMuted, modifier = Modifier.size(18.dp))
                                    }
                                }
                            }
                        }
                    }
                }
            }

            Surface(color = c.card, shadowElevation = 6.dp, modifier = Modifier.fillMaxWidth()) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 12.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    OutlinedTextField(
                        value = pendingCaption,
                        onValueChange = { pendingCaption = it },
                        placeholder = {
                            Text(
                                "Add a caption...",
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                softWrap = false
                            )
                        },
                        singleLine = true,
                        shape = RoundedCornerShape(22.dp),
                        modifier = Modifier.weight(1f)
                    )
                    Box(
                        modifier = Modifier
                            .size(48.dp)
                            .clip(CircleShape)
                            .background(c.accent)
                            .clickable {
                                val batch = pendingFiles
                                val captionText = pendingCaption.trim().takeIf { it.isNotEmpty() }
                                val replyTarget = replyingTo
                                pendingFiles = emptyList()
                                pendingCaption = ""
                                replyingTo = null
                                text = ""
                                scope.launch {
                                    try {
                                        batch.forEachIndexed { idx, file ->
                                            uploadName = if (batch.size > 1) "(${idx + 1}/${batch.size}) ${file.name}" else file.name
                                            uploadPct = 0
                                            val sent = api.uploadDocument(
                                                convId = conversation.id,
                                                fileName = file.name,
                                                mimeType = file.mimeType,
                                                bytes = file.bytes,
                                                caption = if (idx == 0) captionText else null,
                                                clientMsgId = makeClientMsgId(),
                                                onProgress = { pct -> uploadPct = pct },
                                                replyToId = if (idx == 0) replyTarget?.id else null
                                            )
                                            onMessageSent(sent)
                                        }
                                    } catch (e: Exception) {
                                        errorMsg = e.message ?: "Upload failed"
                                    } finally {
                                        uploadPct = null
                                    }
                                }
                            },
                        contentAlignment = Alignment.Center
                    ) {
                        Icon(Icons.AutoMirrored.Filled.Send, contentDescription = "Send", tint = Color.White)
                    }
                }
            }
        }
    }

    // Full-Screen Forward Screen
    forwardIds?.let { ids ->
        ForwardMessageScreen(
            conversations = allConversations,
            currentUserId = currentUser.id,
            messageCount = ids.size,
            api = api,
            onBack = { forwardIds = null },
            onSelectTarget = { targetConvId ->
                scope.launch {
                    runCatching { api.forwardMessages(ids, listOf(targetConvId)) }
                        .onFailure { errorMsg = it.message ?: "Forward failed" }
                    forwardIds = null
                    selectMode = false
                    selectedIds.clear()
                }
            }
        )
    }

    if (confirmDeleteChat) {
        AlertDialog(
            onDismissRequest = { confirmDeleteChat = false },
            title = { Text("Delete \"$title\"?") },
            text = {
                Text(
                    if (conversation.type == "broadcast") {
                        "This deletes the broadcast list. Sent 1-to-1 messages stay in individual chats."
                    } else {
                        "This clears and removes this chat from your list."
                    }
                )
            },
            confirmButton = {
                TextButton(onClick = {
                    confirmDeleteChat = false
                    onDeleteConversation()
                }) {
                    Text("Delete", color = c.danger, fontWeight = FontWeight.Bold)
                }
            },
            dismissButton = {
                TextButton(onClick = { confirmDeleteChat = false }) { Text("Cancel") }
            }
        )
    }

    previewImage?.let { ImageLightboxDialog(attachment = it, api = api, onClose = { previewImage = null }) }
    previewPdf?.let { PdfPreviewDialog(attachment = it, api = api, onClose = { previewPdf = null }) }
}

@Composable
private fun QuickAttachOption(
    icon: ImageVector,
    label: String,
    color: Color,
    onClick: () -> Unit
) {
    val c = LocalFuntimeColors.current
    Column(
        horizontalAlignment = Alignment.CenterHorizontally,
        modifier = Modifier
            .clip(RoundedCornerShape(12.dp))
            .clickable { onClick() }
            .padding(horizontal = 14.dp, vertical = 4.dp)
    ) {
        Box(
            modifier = Modifier
                .size(40.dp)
                .clip(CircleShape)
                .background(color.copy(alpha = 0.14f)),
            contentAlignment = Alignment.Center
        ) {
            Icon(icon, contentDescription = label, tint = color, modifier = Modifier.size(20.dp))
        }
        Spacer(Modifier.height(4.dp))
        Text(label, fontSize = 11.sp, fontWeight = FontWeight.SemiBold, color = c.text)
    }
}
