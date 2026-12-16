package com.funtime.chat.ui.screens

import android.content.Intent
import android.graphics.BitmapFactory
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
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
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.systemBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.OpenInNew
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.ChevronLeft
import androidx.compose.material.icons.filled.ChevronRight
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Image
import androidx.compose.material.icons.filled.Visibility
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FloatingActionButton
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
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import com.funtime.chat.data.FuntimeApi
import com.funtime.chat.model.StatusItem
import com.funtime.chat.model.StatusViewer
import com.funtime.chat.model.User
import com.funtime.chat.model.formatTime
import com.funtime.chat.ui.components.AvatarView
import com.funtime.chat.ui.components.NetworkImage
import com.funtime.chat.ui.components.PickedFile
import com.funtime.chat.ui.components.readPickedFile
import com.funtime.chat.ui.theme.LocalFuntimeColors
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

private val STATUS_COLORS = listOf(
    "#008069" to Color(0xFF008069),
    "#0284C7" to Color(0xFF0284C7),
    "#7C3AED" to Color(0xFF7C3AED),
    "#E11D48" to Color(0xFFE11D48),
    "#D97706" to Color(0xFFD97706),
    "#1E293B" to Color(0xFF1E293B)
)

@Composable
fun StatusScreen(
    currentUser: User,
    api: FuntimeApi,
    onBack: () -> Unit
) {
    val c = LocalFuntimeColors.current
    val context = LocalContext.current
    val scope = rememberCoroutineScope()

    var statuses by remember { mutableStateOf<List<StatusItem>>(emptyList()) }
    var loading by remember { mutableStateOf(true) }
    var createOpen by remember { mutableStateOf(false) }

    var viewerGroup by remember { mutableStateOf<List<StatusItem>?>(null) }
    var viewerIndex by remember { mutableIntStateOf(0) }
    var viewersOpen by remember { mutableStateOf(false) }
    var viewersList by remember { mutableStateOf<List<StatusViewer>>(emptyList()) }

    fun refresh() {
        scope.launch {
            loading = true
            runCatching { api.listStatuses() }
                .onSuccess { statuses = it }
            loading = false
        }
    }

    LaunchedEffect(Unit) { refresh() }

    val myStatuses = statuses.filter { it.userId == currentUser.id }
    val peerGroups = remember(statuses, currentUser.id) {
        statuses.filter { it.userId != currentUser.id }.groupBy { it.userId }.values.toList()
    }

    val activeStatus = viewerGroup?.getOrNull(viewerIndex)
    LaunchedEffect(activeStatus?.id, viewersOpen) {
        val st = activeStatus ?: return@LaunchedEffect
        if (st.userId != currentUser.id) {
            runCatching { api.viewStatus(st.id) }.onSuccess { cnt ->
                statuses = statuses.map {
                    if (it.id == st.id) it.copy(viewedByMe = true, viewCount = cnt) else it
                }
            }
        } else if (viewersOpen) {
            runCatching { api.getStatusViewers(st.id) }.onSuccess { viewersList = it }
        }
    }

    Scaffold(
        containerColor = c.surface,
        modifier = Modifier
            .fillMaxSize()
            .systemBarsPadding(),
        floatingActionButton = {
            FloatingActionButton(
                onClick = { createOpen = true },
                containerColor = c.accent,
                contentColor = Color.White,
                shape = RoundedCornerShape(18.dp)
            ) {
                Icon(Icons.Default.Add, contentDescription = "Add Status")
            }
        }
    ) { innerPadding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(c.headerBg)
                    .padding(horizontal = 6.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                IconButton(onClick = onBack) {
                    Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Back", tint = c.headerText)
                }
                Text(
                    text = "Status",
                    color = c.headerText,
                    fontSize = 19.sp,
                    fontWeight = FontWeight.Bold,
                    modifier = Modifier.weight(1f)
                )
            }

            if (loading) {
                Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    CircularProgressIndicator(color = c.accent)
                }
            } else {
                LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(14.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    item {
                        Text(
                            text = "MY STATUS",
                            color = c.textMuted,
                            fontSize = 11.sp,
                            fontWeight = FontWeight.Bold
                        )
                    }
                    item {
                        Surface(
                            shape = RoundedCornerShape(16.dp),
                            color = c.card,
                            shadowElevation = 0.5.dp,
                            modifier = Modifier
                                .fillMaxWidth()
                                .clickable {
                                    if (myStatuses.isEmpty()) {
                                        createOpen = true
                                    } else {
                                        viewerGroup = myStatuses
                                        viewerIndex = 0
                                        viewersOpen = false
                                    }
                                }
                        ) {
                            Row(
                                modifier = Modifier.padding(12.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(12.dp)
                            ) {
                                Box(
                                    modifier = if (myStatuses.isNotEmpty()) {
                                        Modifier.border(2.dp, c.accent, CircleShape).padding(2.dp)
                                    } else {
                                        Modifier
                                    }
                                ) {
                                    AvatarView(
                                        label = currentUser.displayName,
                                        avatarPath = currentUser.avatarUrl,
                                        api = api,
                                        size = 48.dp
                                    )
                                }
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(
                                        text = if (myStatuses.isEmpty()) "Tap to add status" else "My Updates (${myStatuses.size})",
                                        color = c.text,
                                        fontWeight = FontWeight.Bold,
                                        fontSize = 15.sp
                                    )
                                    Text(
                                        text = if (myStatuses.isEmpty()) {
                                            "Text, link or photo · 24h"
                                        } else {
                                            "Latest ${formatTime(myStatuses.first().createdAt)}"
                                        },
                                        color = c.textMuted,
                                        fontSize = 12.sp
                                    )
                                }
                                if (myStatuses.isNotEmpty()) {
                                    Row(
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(4.dp),
                                        modifier = Modifier
                                            .clip(RoundedCornerShape(14.dp))
                                            .background(c.accentSoft)
                                            .padding(horizontal = 10.dp, vertical = 5.dp)
                                    ) {
                                        Icon(Icons.Default.Visibility, contentDescription = "Views", tint = c.accent, modifier = Modifier.size(15.dp))
                                        Text(
                                            text = myStatuses.sumOf { it.viewCount }.toString(),
                                            color = c.accent,
                                            fontWeight = FontWeight.Bold,
                                            fontSize = 12.sp
                                        )
                                    }
                                }
                            }
                        }
                    }

                    item {
                        Spacer(Modifier.height(4.dp))
                        Text(
                            text = "RECENT UPDATES",
                            color = c.textMuted,
                            fontSize = 11.sp,
                            fontWeight = FontWeight.Bold
                        )
                    }

                    if (peerGroups.isEmpty()) {
                        item {
                            Text(
                                text = "No recent updates from your contacts.",
                                color = c.textMuted,
                                fontSize = 13.sp,
                                modifier = Modifier.padding(vertical = 12.dp)
                            )
                        }
                    } else {
                        items(peerGroups, key = { it.first().userId }) { group ->
                            val first = group.first()
                            val hasUnseen = group.any { !it.viewedByMe }
                            Surface(
                                shape = RoundedCornerShape(16.dp),
                                color = c.card,
                                shadowElevation = 0.5.dp,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clickable {
                                        viewerGroup = group
                                        viewerIndex = 0
                                        viewersOpen = false
                                    }
                            ) {
                                Row(
                                    modifier = Modifier.padding(12.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(12.dp)
                                ) {
                                    Box(
                                        modifier = Modifier
                                            .border(
                                                2.dp,
                                                if (hasUnseen) c.accent else c.textMuted.copy(alpha = 0.4f),
                                                CircleShape
                                            )
                                            .padding(2.dp)
                                    ) {
                                        AvatarView(
                                            label = first.displayName,
                                            avatarPath = first.avatarUrl,
                                            api = api,
                                            size = 48.dp
                                        )
                                    }
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(first.displayName, color = c.text, fontWeight = FontWeight.SemiBold, fontSize = 15.sp)
                                        Text("@${first.username} · ${formatTime(first.createdAt)}", color = c.textMuted, fontSize = 12.sp)
                                    }
                                    Text("${group.size}", color = c.textMuted, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    if (createOpen) {
        CreateStatusDialog(
            api = api,
            onClose = { createOpen = false },
            onCreated = {
                createOpen = false
                refresh()
            }
        )
    }

    if (activeStatus != null && viewerGroup != null) {
        val group = viewerGroup!!
        Dialog(
            onDismissRequest = { viewerGroup = null },
            properties = DialogProperties(usePlatformDefaultWidth = false)
        ) {
            val bgColor = runCatching {
                Color(android.graphics.Color.parseColor(activeStatus.bgColor))
            }.getOrDefault(Color(0xFF008069))

            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(if (activeStatus.type == "image") Color.Black else bgColor)
                    .systemBarsPadding()
            ) {
                Column(modifier = Modifier.fillMaxSize()) {
                    // Progress indicators
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 12.dp, vertical = 10.dp),
                        horizontalArrangement = Arrangement.spacedBy(4.dp)
                    ) {
                        group.forEachIndexed { idx, _ ->
                            Box(
                                modifier = Modifier
                                    .weight(1f)
                                    .height(3.dp)
                                    .clip(RoundedCornerShape(999.dp))
                                    .background(if (idx <= viewerIndex) Color.White else Color.White.copy(alpha = 0.35f))
                            )
                        }
                    }

                    // Header
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 12.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        AvatarView(
                            label = activeStatus.displayName,
                            avatarPath = activeStatus.avatarUrl,
                            api = api,
                            size = 38.dp
                        )
                        Spacer(Modifier.width(10.dp))
                        Column(modifier = Modifier.weight(1f)) {
                            Text(activeStatus.displayName, color = Color.White, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                            Text("@${activeStatus.username} · ${formatTime(activeStatus.createdAt)}", color = Color.White.copy(alpha = 0.8f), fontSize = 11.sp)
                        }
                        if (activeStatus.userId == currentUser.id) {
                            IconButton(onClick = {
                                scope.launch {
                                    runCatching { api.deleteStatus(activeStatus.id) }.onSuccess {
                                        val remaining = group.filterNot { it.id == activeStatus.id }
                                        if (remaining.isEmpty()) viewerGroup = null
                                        else {
                                            viewerGroup = remaining
                                            viewerIndex = viewerIndex.coerceAtMost(remaining.lastIndex)
                                        }
                                        refresh()
                                    }
                                }
                            }) {
                                Icon(Icons.Default.Delete, contentDescription = "Delete", tint = Color.White)
                            }
                        }
                        IconButton(onClick = { viewerGroup = null }) {
                            Icon(Icons.Default.Close, contentDescription = "Close", tint = Color.White)
                        }
                    }

                    // Body
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .fillMaxWidth()
                            .padding(20.dp),
                        contentAlignment = Alignment.Center
                    ) {
                        Column(horizontalAlignment = Alignment.CenterHorizontally) {
                            if (activeStatus.type == "image" && activeStatus.attachmentId != null) {
                                NetworkImage(
                                    url = api.getDocumentUrl(activeStatus.attachmentId),
                                    api = api,
                                    contentDescription = "Status media",
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .heightIn(max = 420.dp)
                                        .clip(RoundedCornerShape(14.dp)),
                                    contentScale = ContentScale.Fit
                                )
                            }
                            if (!activeStatus.textBody.isNullOrBlank()) {
                                Spacer(Modifier.height(14.dp))
                                Text(
                                    text = activeStatus.textBody,
                                    color = Color.White,
                                    fontSize = if (activeStatus.type == "image") 16.sp else 22.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    textAlign = TextAlign.Center
                                )
                            }
                            if (!activeStatus.linkUrl.isNullOrBlank()) {
                                Spacer(Modifier.height(16.dp))
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                                    modifier = Modifier
                                        .clip(RoundedCornerShape(24.dp))
                                        .background(Color.White)
                                        .clickable {
                                            runCatching {
                                                context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(activeStatus.linkUrl)))
                                            }
                                        }
                                        .padding(horizontal = 16.dp, vertical = 9.dp)
                                ) {
                                    Icon(Icons.AutoMirrored.Filled.OpenInNew, contentDescription = null, tint = Color(0xFF008069), modifier = Modifier.size(16.dp))
                                    Text(
                                        text = activeStatus.linkUrl,
                                        color = Color(0xFF111B21),
                                        fontWeight = FontWeight.Bold,
                                        fontSize = 12.sp,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                }
                            }
                        }

                        if (viewerIndex > 0) {
                            IconButton(
                                onClick = { viewerIndex -= 1 },
                                modifier = Modifier
                                    .align(Alignment.CenterStart)
                                    .clip(CircleShape)
                                    .background(Color.Black.copy(alpha = 0.4f))
                            ) {
                                Icon(Icons.Default.ChevronLeft, contentDescription = "Previous", tint = Color.White)
                            }
                        }
                        if (viewerIndex < group.lastIndex) {
                            IconButton(
                                onClick = { viewerIndex += 1 },
                                modifier = Modifier
                                    .align(Alignment.CenterEnd)
                                    .clip(CircleShape)
                                    .background(Color.Black.copy(alpha = 0.4f))
                            ) {
                                Icon(Icons.Default.ChevronRight, contentDescription = "Next", tint = Color.White)
                            }
                        }
                    }

                    // Owner view counter + viewers sheet
                    if (activeStatus.userId == currentUser.id) {
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .background(Color.Black.copy(alpha = 0.72f))
                                .clickable { viewersOpen = !viewersOpen }
                                .padding(horizontal = 16.dp, vertical = 12.dp)
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.Center,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Icon(Icons.Default.Visibility, contentDescription = null, tint = Color(0xFF00A884), modifier = Modifier.size(18.dp))
                                Spacer(Modifier.width(6.dp))
                                Text("Viewed by ${activeStatus.viewCount}", color = Color.White, fontWeight = FontWeight.Bold, fontSize = 13.sp)
                            }
                            if (viewersOpen) {
                                Spacer(Modifier.height(8.dp))
                                if (viewersList.isEmpty()) {
                                    Text("No views yet", color = Color.White.copy(alpha = 0.7f), fontSize = 12.sp)
                                } else {
                                    LazyColumn(modifier = Modifier.heightIn(max = 160.dp)) {
                                        items(viewersList, key = { it.userId }) { v ->
                                            Row(
                                                modifier = Modifier
                                                    .fillMaxWidth()
                                                    .padding(vertical = 4.dp),
                                                horizontalArrangement = Arrangement.SpaceBetween
                                            ) {
                                                Text("${v.displayName} (@${v.username})", color = Color.White, fontSize = 12.sp)
                                                Text(formatTime(v.viewedAt), color = Color.White.copy(alpha = 0.7f), fontSize = 11.sp)
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun CreateStatusDialog(
    api: FuntimeApi,
    onClose: () -> Unit,
    onCreated: () -> Unit
) {
    val c = LocalFuntimeColors.current
    val context = LocalContext.current
    val scope = rememberCoroutineScope()

    var mode by remember { mutableStateOf("text") }
    var textBody by remember { mutableStateOf("") }
    var linkUrl by remember { mutableStateOf("") }
    var bgHex by remember { mutableStateOf(STATUS_COLORS.first().first) }
    var pickedImage by remember { mutableStateOf<PickedFile?>(null) }
    var thumbBmp by remember { mutableStateOf<ImageBitmap?>(null) }
    var submitting by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    val imagePicker = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { uri: Uri? ->
        if (uri == null) return@rememberLauncherForActivityResult
        scope.launch {
            val loaded = readPickedFile(context, uri) ?: return@launch
            pickedImage = loaded
            thumbBmp = withContext(Dispatchers.Default) {
                val opts = BitmapFactory.Options().apply { inSampleSize = 2 }
                BitmapFactory.decodeByteArray(loaded.bytes, 0, loaded.bytes.size, opts)?.asImageBitmap()
            }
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
            Column(modifier = Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text("New 24h Status", fontWeight = FontWeight.Bold, fontSize = 17.sp, color = c.text)
                    IconButton(onClick = onClose) {
                        Icon(Icons.Default.Close, contentDescription = "Close", tint = c.textMuted)
                    }
                }

                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                    listOf("text" to "Text / Link", "image" to "Image").forEach { (k, label) ->
                        val selected = mode == k
                        Box(
                            modifier = Modifier
                                .weight(1f)
                                .clip(RoundedCornerShape(10.dp))
                                .background(if (selected) c.accent else c.surfaceAlt)
                                .clickable { mode = k }
                                .padding(vertical = 9.dp),
                            contentAlignment = Alignment.Center
                        ) {
                            Text(label, color = if (selected) Color.White else c.textMuted, fontWeight = FontWeight.Bold, fontSize = 13.sp)
                        }
                    }
                }

                if (mode == "text") {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        STATUS_COLORS.forEach { (hex, col) ->
                            Box(
                                modifier = Modifier
                                    .size(28.dp)
                                    .clip(CircleShape)
                                    .background(col)
                                    .border(2.dp, if (bgHex == hex) c.text else Color.Transparent, CircleShape)
                                    .clickable { bgHex = hex }
                            )
                        }
                    }
                } else {
                    if (thumbBmp != null) {
                        Image(
                            bitmap = thumbBmp!!,
                            contentDescription = "Preview",
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(160.dp)
                                .clip(RoundedCornerShape(12.dp))
                                .clickable { imagePicker.launch("image/*") },
                            contentScale = ContentScale.Crop
                        )
                    } else {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(12.dp))
                                .background(c.surfaceAlt)
                                .clickable { imagePicker.launch("image/*") }
                                .padding(16.dp),
                            horizontalArrangement = Arrangement.Center,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Icon(Icons.Default.Image, contentDescription = null, tint = c.accent)
                            Spacer(Modifier.width(8.dp))
                            Text("Choose photo", color = c.accent, fontWeight = FontWeight.SemiBold, fontSize = 13.sp)
                        }
                    }
                }

                OutlinedTextField(
                    value = textBody,
                    onValueChange = { textBody = it },
                    placeholder = {
                        Text(
                            if (mode == "image") "Caption (optional)..." else "Status text...",
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            softWrap = false,
                            fontSize = 13.sp
                        )
                    },
                    singleLine = true,
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier.fillMaxWidth()
                )

                OutlinedTextField(
                    value = linkUrl,
                    onValueChange = { linkUrl = it },
                    placeholder = {
                        Text(
                            "Link URL (optional)...",
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            softWrap = false,
                            fontSize = 13.sp
                        )
                    },
                    singleLine = true,
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier.fillMaxWidth()
                )

                error?.let { Text(it, color = c.danger, fontSize = 12.sp) }

                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
                    TextButton(onClick = onClose) { Text("Cancel") }
                    Spacer(Modifier.width(8.dp))
                    Button(
                        enabled = !submitting,
                        onClick = {
                            if (submitting) return@Button
                            submitting = true
                            error = null
                            scope.launch {
                                try {
                                    if (mode == "image") {
                                        val img = pickedImage ?: throw Exception("Choose a photo")
                                        api.uploadStatusMedia(
                                            img.name,
                                            img.mimeType,
                                            img.bytes,
                                            textBody.trim().takeIf { it.isNotEmpty() },
                                            linkUrl.trim().takeIf { it.isNotEmpty() },
                                            bgHex
                                        )
                                    } else {
                                        if (textBody.isBlank() && linkUrl.isBlank()) {
                                            throw Exception("Enter status text or link")
                                        }
                                        api.createStatus(
                                            textBody.trim().takeIf { it.isNotEmpty() },
                                            linkUrl.trim().takeIf { it.isNotEmpty() },
                                            bgHex
                                        )
                                    }
                                    onCreated()
                                } catch (e: Exception) {
                                    error = e.message ?: "Failed to post status"
                                } finally {
                                    submitting = false
                                }
                            }
                        },
                        colors = ButtonDefaults.buttonColors(containerColor = c.accent)
                    ) {
                        Text(if (submitting) "Posting..." else "Post", color = Color.White)
                    }
                }
            }
        }
    }
}
