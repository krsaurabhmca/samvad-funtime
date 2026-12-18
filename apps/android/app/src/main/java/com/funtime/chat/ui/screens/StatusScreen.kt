package com.funtime.chat.ui.screens

import android.content.Intent
import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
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
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.OpenInNew
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.CameraAlt
import androidx.compose.material.icons.filled.ChevronLeft
import androidx.compose.material.icons.filled.ChevronRight
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Visibility
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FloatingActionButton
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.funtime.chat.data.FuntimeApi
import com.funtime.chat.model.StatusItem
import com.funtime.chat.model.StatusViewer
import com.funtime.chat.model.User
import com.funtime.chat.model.formatTime
import com.funtime.chat.ui.components.AvatarView
import com.funtime.chat.ui.components.NetworkImage
import com.funtime.chat.ui.theme.LocalFuntimeColors
import com.funtime.chat.ui.theme.bottomImeAndNavPadding
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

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
    var storyProgress by remember { mutableFloatStateOf(0f) }
    var isHolding by remember { mutableStateOf(false) }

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
    LaunchedEffect(activeStatus?.id, viewerIndex) {
        storyProgress = 0f
    }

    LaunchedEffect(activeStatus?.id, viewerIndex, viewerGroup, isHolding, viewersOpen) {
        val group = viewerGroup ?: return@LaunchedEffect
        if (activeStatus == null || isHolding || viewersOpen) return@LaunchedEffect
        while (storyProgress < 1f) {
            delay(50)
            storyProgress = (storyProgress + 0.01f).coerceAtMost(1f)
        }
        if (viewerIndex < group.lastIndex) {
            viewerIndex += 1
            storyProgress = 0f
        } else {
            viewerGroup = null
            storyProgress = 0f
        }
    }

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

    if (createOpen) {
        CreateStatusScreen(
            api = api,
            onBack = { createOpen = false },
            onCreated = {
                createOpen = false
                refresh()
            }
        )
        return
    }

    if (activeStatus != null && viewerGroup != null) {
        BackHandler { viewerGroup = null }
        val group = viewerGroup!!
        val bgColor = runCatching {
            Color(android.graphics.Color.parseColor(activeStatus.bgColor))
        }.getOrDefault(Color(0xFF008069))

        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(if (activeStatus.type == "image") Color.Black else bgColor)
                .statusBarsPadding()
                .bottomImeAndNavPadding()
        ) {
            Column(modifier = Modifier.fillMaxSize()) {
                // Animated Progress Indicators
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 12.dp, vertical = 10.dp),
                    horizontalArrangement = Arrangement.spacedBy(4.dp)
                ) {
                    group.forEachIndexed { idx, _ ->
                        val frac = when {
                            idx < viewerIndex -> 1f
                            idx == viewerIndex -> storyProgress.coerceIn(0f, 1f)
                            else -> 0f
                        }
                        Box(
                            modifier = Modifier
                                .weight(1f)
                                .height(3.dp)
                                .clip(RoundedCornerShape(999.dp))
                                .background(Color.White.copy(alpha = 0.35f))
                        ) {
                            if (frac > 0f) {
                                Box(
                                    modifier = Modifier
                                        .fillMaxWidth(frac)
                                        .height(3.dp)
                                        .clip(RoundedCornerShape(999.dp))
                                        .background(Color.White)
                                )
                            }
                        }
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
                        Text("@${activeStatus.username} · ${formatTime(activeStatus.createdAt)}", color = Color.White.copy(alpha = 0.82f), fontSize = 11.sp)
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

                // Body (Hold to pause, Tap left/right to navigate)
                Box(
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxWidth()
                        .pointerInput(viewerIndex, group.size) {
                            detectTapGestures(
                                onPress = {
                                    isHolding = true
                                    try {
                                        awaitRelease()
                                    } finally {
                                        isHolding = false
                                    }
                                },
                                onTap = { offset ->
                                    if (offset.x < size.width * 0.3f) {
                                        if (viewerIndex > 0) {
                                            viewerIndex -= 1
                                            storyProgress = 0f
                                        }
                                    } else {
                                        if (viewerIndex < group.lastIndex) {
                                            viewerIndex += 1
                                            storyProgress = 0f
                                        } else {
                                            viewerGroup = null
                                            storyProgress = 0f
                                        }
                                    }
                                }
                            )
                        }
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
                                fontSize = if (activeStatus.type == "image") 16.sp else 24.sp,
                                fontWeight = FontWeight.Bold,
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

                // Owner view counter + viewers drawer
                if (activeStatus.userId == currentUser.id) {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .background(Color.Black.copy(alpha = 0.72f))
                            .clickable { viewersOpen = !viewersOpen }
                            .padding(horizontal = 16.dp, vertical = 14.dp)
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
                            Spacer(Modifier.height(10.dp))
                            if (viewersList.isEmpty()) {
                                Text("No views yet", color = Color.White.copy(alpha = 0.7f), fontSize = 12.sp)
                            } else {
                                LazyColumn(modifier = Modifier.heightIn(max = 180.dp)) {
                                    items(viewersList, key = { it.userId }) { v ->
                                        Row(
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .padding(vertical = 5.dp),
                                            horizontalArrangement = Arrangement.SpaceBetween
                                        ) {
                                            Text("${v.displayName} (@${v.username})", color = Color.White, fontSize = 13.sp)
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
        return
    }

    Scaffold(
        containerColor = c.surface,
        modifier = Modifier
            .fillMaxSize()
            .statusBarsPadding()
            .bottomImeAndNavPadding(),
        floatingActionButton = {
            FloatingActionButton(
                onClick = { createOpen = true },
                containerColor = c.headerAccent,
                contentColor = Color.White,
                shape = RoundedCornerShape(16.dp)
            ) {
                Icon(Icons.Default.CameraAlt, contentDescription = "Add Status")
            }
        }
    ) { innerPadding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
                .background(c.surface)
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(c.headerBg)
                    .padding(horizontal = 6.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                IconButton(onClick = onBack, modifier = Modifier.size(40.dp)) {
                    Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Back", tint = c.headerText)
                }
                Spacer(Modifier.width(4.dp))
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = "Updates",
                        color = c.headerText,
                        fontSize = 19.sp,
                        fontWeight = FontWeight.Bold
                    )
                    Text(
                        text = "24-hour status stories",
                        color = c.headerText.copy(alpha = 0.8f),
                        fontSize = 11.sp
                    )
                }
                IconButton(onClick = { createOpen = true }) {
                    Icon(Icons.Default.Add, contentDescription = "New Status", tint = c.headerText)
                }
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
                            fontWeight = FontWeight.Bold,
                            letterSpacing = 0.6.sp
                        )
                    }
                    item {
                        Surface(
                            shape = RoundedCornerShape(16.dp),
                            color = c.card,
                            modifier = Modifier
                                .fillMaxWidth()
                                .border(1.dp, c.border.copy(alpha = 0.7f), RoundedCornerShape(16.dp))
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
                                modifier = Modifier.padding(14.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(12.dp)
                            ) {
                                Box(contentAlignment = Alignment.BottomEnd) {
                                    Box(
                                        modifier = if (myStatuses.isNotEmpty()) {
                                            Modifier.border(2.5.dp, c.accent, CircleShape).padding(2.5.dp)
                                        } else {
                                            Modifier
                                        }
                                    ) {
                                        AvatarView(
                                            label = currentUser.displayName,
                                            avatarPath = currentUser.avatarUrl,
                                            api = api,
                                            size = 50.dp
                                        )
                                    }
                                    if (myStatuses.isEmpty()) {
                                        Box(
                                            modifier = Modifier
                                                .size(20.dp)
                                                .clip(CircleShape)
                                                .background(c.accent)
                                                .border(1.5.dp, c.card, CircleShape),
                                            contentAlignment = Alignment.Center
                                        ) {
                                            Icon(Icons.Default.Add, contentDescription = null, tint = Color.White, modifier = Modifier.size(14.dp))
                                        }
                                    }
                                }
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(
                                        text = if (myStatuses.isEmpty()) "Add to my status" else "My Status (${myStatuses.size})",
                                        color = c.text,
                                        fontWeight = FontWeight.Bold,
                                        fontSize = 15.sp
                                    )
                                    Text(
                                        text = if (myStatuses.isEmpty()) {
                                            "Share text, link, or photo"
                                        } else {
                                            "Updated ${formatTime(myStatuses.first().createdAt)}"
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
                                            .clip(RoundedCornerShape(16.dp))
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
                            fontWeight = FontWeight.Bold,
                            letterSpacing = 0.6.sp
                        )
                    }

                    if (peerGroups.isEmpty()) {
                        item {
                            Surface(
                                shape = RoundedCornerShape(16.dp),
                                color = c.card,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .border(1.dp, c.border.copy(alpha = 0.6f), RoundedCornerShape(16.dp))
                            ) {
                                Text(
                                    text = "No recent updates from your contacts.",
                                    color = c.textMuted,
                                    fontSize = 13.sp,
                                    modifier = Modifier.padding(18.dp)
                                )
                            }
                        }
                    } else {
                        items(peerGroups, key = { it.first().userId }) { group ->
                            val first = group.first()
                            val hasUnseen = group.any { !it.viewedByMe }
                            Surface(
                                shape = RoundedCornerShape(16.dp),
                                color = c.card,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .border(1.dp, c.border.copy(alpha = 0.65f), RoundedCornerShape(16.dp))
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
                                                2.5.dp,
                                                if (hasUnseen) c.accent else c.textMuted.copy(alpha = 0.4f),
                                                CircleShape
                                            )
                                            .padding(2.5.dp)
                                    ) {
                                        AvatarView(
                                            label = first.displayName,
                                            avatarPath = first.avatarUrl,
                                            api = api,
                                            size = 48.dp
                                        )
                                    }
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(first.displayName, color = c.text, fontWeight = FontWeight.Bold, fontSize = 15.sp)
                                        Text("@${first.username} · ${formatTime(first.createdAt)}", color = c.textMuted, fontSize = 12.sp)
                                    }
                                    Box(
                                        modifier = Modifier
                                            .clip(CircleShape)
                                            .background(if (hasUnseen) c.accentSoft else c.surfaceAlt)
                                            .padding(horizontal = 9.dp, vertical = 4.dp)
                                    ) {
                                        Text(
                                            text = "${group.size}",
                                            color = if (hasUnseen) c.accent else c.textMuted,
                                            fontSize = 12.sp,
                                            fontWeight = FontWeight.Bold
                                        )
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
