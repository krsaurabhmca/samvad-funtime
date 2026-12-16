package com.funtime.chat.ui.screens

import android.graphics.BitmapFactory
import android.net.Uri
import androidx.activity.compose.BackHandler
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
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.Forward
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material.icons.filled.Campaign
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Group
import androidx.compose.material.icons.filled.Image
import androidx.compose.material.icons.filled.Link
import androidx.compose.material.icons.filled.PersonAdd
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.TextFields
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CheckboxDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.funtime.chat.data.FuntimeApi
import com.funtime.chat.model.Conversation
import com.funtime.chat.model.User
import com.funtime.chat.model.displayTitle
import com.funtime.chat.model.peerMember
import com.funtime.chat.ui.components.AvatarView
import com.funtime.chat.ui.components.PickedFile
import com.funtime.chat.ui.components.readPickedFile
import com.funtime.chat.ui.theme.LocalFuntimeColors
import com.funtime.chat.ui.theme.bottomImeAndNavPadding
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

@Composable
fun ScreenTopBar(
    title: String,
    subtitle: String? = null,
    onBack: () -> Unit,
    trailing: @Composable (() -> Unit)? = null
) {
    val c = LocalFuntimeColors.current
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
                text = title,
                color = c.headerText,
                fontSize = 18.sp,
                fontWeight = FontWeight.Bold,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
            if (!subtitle.isNullOrBlank()) {
                Text(
                    text = subtitle,
                    color = c.headerText.copy(alpha = 0.8f),
                    fontSize = 12.sp,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
            }
        }
        trailing?.invoke()
    }
}

@Composable
private fun fullScreenFieldColors() = OutlinedTextFieldDefaults.colors(
    focusedBorderColor = LocalFuntimeColors.current.accent,
    unfocusedBorderColor = LocalFuntimeColors.current.border,
    focusedContainerColor = LocalFuntimeColors.current.card,
    unfocusedContainerColor = LocalFuntimeColors.current.card,
    focusedTextColor = LocalFuntimeColors.current.text,
    unfocusedTextColor = LocalFuntimeColors.current.text,
    focusedLabelColor = LocalFuntimeColors.current.accent,
    unfocusedLabelColor = LocalFuntimeColors.current.textMuted,
    cursorColor = LocalFuntimeColors.current.accent
)

/** Full dedicated screen for starting a 1-to-1 chat by exact username or mobile. */
@Composable
fun NewDirectChatScreen(
    api: FuntimeApi,
    onBack: () -> Unit,
    onCreated: (Conversation) -> Unit
) {
    BackHandler { onBack() }
    val c = LocalFuntimeColors.current
    val scope = rememberCoroutineScope()
    var query by remember { mutableStateOf("") }
    var users by remember { mutableStateOf<List<User>>(emptyList()) }
    var loading by remember { mutableStateOf(false) }
    var startingUserId by remember { mutableStateOf<Long?>(null) }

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

    Column(
        modifier = Modifier
            .fillMaxSize()
            .statusBarsPadding()
            .bottomImeAndNavPadding()
            .background(c.surface)
    ) {
        ScreenTopBar(
            title = "Start New Chat",
            subtitle = "Search by exact username or mobile",
            onBack = onBack
        )

        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            OutlinedTextField(
                value = query,
                onValueChange = { query = it },
                label = {
                    Text(
                        "Exact Username or Mobile Number",
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        softWrap = false
                    )
                },
                leadingIcon = { Icon(Icons.Default.Search, contentDescription = null, tint = c.accent) },
                trailingIcon = {
                    if (query.isNotEmpty()) {
                        IconButton(onClick = { query = "" }) {
                            Icon(Icons.Default.Close, contentDescription = "Clear", tint = c.textMuted)
                        }
                    }
                },
                singleLine = true,
                colors = fullScreenFieldColors(),
                shape = RoundedCornerShape(14.dp),
                modifier = Modifier.fillMaxWidth()
            )

            Surface(
                shape = RoundedCornerShape(16.dp),
                color = c.card,
                modifier = Modifier
                    .fillMaxWidth()
                    .border(1.dp, c.border.copy(alpha = 0.7f), RoundedCornerShape(16.dp))
            ) {
                when {
                    query.trim().isEmpty() -> {
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(24.dp),
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            Box(
                                modifier = Modifier
                                    .size(48.dp)
                                    .clip(CircleShape)
                                    .background(c.accentSoft),
                                contentAlignment = Alignment.Center
                            ) {
                                Icon(Icons.Default.PersonAdd, contentDescription = null, tint = c.accent)
                            }
                            Text(
                                text = "Private Directory Search",
                                color = c.text,
                                fontWeight = FontWeight.Bold,
                                fontSize = 15.sp
                            )
                            Text(
                                text = "Enter someone's complete mobile number or exact @username to start a 1-to-1 conversation.",
                                color = c.textMuted,
                                fontSize = 13.sp,
                                textAlign = TextAlign.Center
                            )
                        }
                    }
                    loading -> {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(20.dp),
                            horizontalArrangement = Arrangement.Center,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            CircularProgressIndicator(color = c.accent, strokeWidth = 2.dp, modifier = Modifier.size(20.dp))
                            Spacer(Modifier.width(10.dp))
                            Text("Searching directory...", color = c.textMuted, fontSize = 13.sp)
                        }
                    }
                    users.isEmpty() -> {
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(24.dp),
                            horizontalAlignment = Alignment.CenterHorizontally
                        ) {
                            Text(
                                text = "No matching user found",
                                color = c.text,
                                fontWeight = FontWeight.SemiBold,
                                fontSize = 14.sp
                            )
                            Spacer(Modifier.height(4.dp))
                            Text(
                                text = "Check spelling or enter the full 10-digit mobile number.",
                                color = c.textMuted,
                                fontSize = 12.sp,
                                textAlign = TextAlign.Center
                            )
                        }
                    }
                    else -> {
                        Column(modifier = Modifier.padding(8.dp)) {
                            users.forEach { u ->
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .clip(RoundedCornerShape(12.dp))
                                        .clickable(enabled = startingUserId == null) {
                                            startingUserId = u.id
                                            scope.launch {
                                                runCatching { api.createOrGetDirect(u.id) }
                                                    .onSuccess { onCreated(it) }
                                                    .onFailure { startingUserId = null }
                                            }
                                        }
                                        .padding(12.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(12.dp)
                                ) {
                                    AvatarView(label = u.displayName, avatarPath = u.avatarUrl, api = api, size = 46.dp)
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(u.displayName, color = c.text, fontWeight = FontWeight.Bold, fontSize = 15.sp)
                                        Text("@${u.username}", color = c.textMuted, fontSize = 13.sp)
                                    }
                                    if (startingUserId == u.id) {
                                        CircularProgressIndicator(color = c.accent, strokeWidth = 2.dp, modifier = Modifier.size(20.dp))
                                    } else {
                                        Box(
                                            modifier = Modifier
                                                .clip(RoundedCornerShape(20.dp))
                                                .background(c.accent)
                                                .padding(horizontal = 14.dp, vertical = 7.dp)
                                        ) {
                                            Text("Message", color = Color.White, fontWeight = FontWeight.Bold, fontSize = 12.sp)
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

/** Full dedicated screen for creating a Group Chat or Broadcast List. */
@Composable
fun NewAudienceScreen(
    isBroadcast: Boolean,
    api: FuntimeApi,
    onBack: () -> Unit,
    onCreated: (Conversation) -> Unit
) {
    BackHandler { onBack() }
    val c = LocalFuntimeColors.current
    val scope = rememberCoroutineScope()

    var title by remember { mutableStateOf("") }
    var query by remember { mutableStateOf("") }
    var contacts by remember { mutableStateOf<List<User>>(emptyList()) }
    var exactResults by remember { mutableStateOf<List<User>>(emptyList()) }
    val selected = remember { mutableStateListOf<User>() }
    var submitting by remember { mutableStateOf(false) }
    var loadingContacts by remember { mutableStateOf(true) }
    var errorMsg by remember { mutableStateOf<String?>(null) }

    LaunchedEffect(Unit) {
        runCatching { api.listContacts() }
            .onSuccess { contacts = it }
            .onFailure { errorMsg = it.message }
        loadingContacts = false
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

    fun toggleUser(u: User) {
        val idx = selected.indexOfFirst { it.id == u.id }
        if (idx >= 0) selected.removeAt(idx) else selected.add(u)
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .statusBarsPadding()
            .bottomImeAndNavPadding()
            .background(c.surface)
    ) {
        ScreenTopBar(
            title = if (isBroadcast) "New Broadcast" else "New Group",
            subtitle = if (selected.isEmpty()) {
                if (isBroadcast) "Select recipients for 1-to-1 delivery" else "Add members from chats or exact lookup"
            } else {
                "${selected.size} selected"
            },
            onBack = onBack
        )

        Column(
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth()
        ) {
            // Identity Header Card
            Surface(
                color = c.card,
                shadowElevation = 1.dp,
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(
                    modifier = Modifier.padding(horizontal = 16.dp, vertical = 14.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        Box(
                            modifier = Modifier
                                .size(48.dp)
                                .clip(CircleShape)
                                .background(c.accentSoft),
                            contentAlignment = Alignment.Center
                        ) {
                            Icon(
                                imageVector = if (isBroadcast) Icons.Default.Campaign else Icons.Default.Group,
                                contentDescription = null,
                                tint = c.accent,
                                modifier = Modifier.size(24.dp)
                            )
                        }
                        OutlinedTextField(
                            value = title,
                            onValueChange = { title = it },
                            label = {
                                Text(
                                    if (isBroadcast) "Broadcast List Name" else "Group Name",
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                    softWrap = false
                                )
                            },
                            singleLine = true,
                            colors = fullScreenFieldColors(),
                            shape = RoundedCornerShape(13.dp),
                            modifier = Modifier.weight(1f)
                        )
                    }

                    if (isBroadcast) {
                        Text(
                            text = "Messages sent here deliver privately as 1-to-1 chats to each recipient.",
                            color = c.textMuted,
                            fontSize = 12.sp
                        )
                    }

                    // Selected Chips Strip
                    if (selected.isNotEmpty()) {
                        LazyRow(
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            items(selected, key = { it.id }) { u ->
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                                    modifier = Modifier
                                        .clip(RoundedCornerShape(20.dp))
                                        .background(c.accentSoft)
                                        .clickable { toggleUser(u) }
                                        .padding(start = 6.dp, end = 10.dp, top = 5.dp, bottom = 5.dp)
                                ) {
                                    AvatarView(label = u.displayName, avatarPath = u.avatarUrl, api = api, size = 22.dp)
                                    Text(u.displayName, color = c.accent, fontWeight = FontWeight.SemiBold, fontSize = 12.sp, maxLines = 1)
                                    Icon(Icons.Default.Close, contentDescription = "Remove", tint = c.accent, modifier = Modifier.size(14.dp))
                                }
                            }
                        }
                    }

                    // Search bar
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(42.dp)
                            .clip(RoundedCornerShape(12.dp))
                            .background(c.surfaceAlt)
                            .padding(horizontal = 12.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Icon(Icons.Default.Search, contentDescription = null, tint = c.textMuted, modifier = Modifier.size(18.dp))
                        Spacer(Modifier.width(8.dp))
                        Box(modifier = Modifier.weight(1f), contentAlignment = Alignment.CenterStart) {
                            if (query.isEmpty()) {
                                Text(
                                    text = "Add by exact username or mobile...",
                                    color = c.textMuted,
                                    fontSize = 13.sp,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                    softWrap = false
                                )
                            }
                            BasicTextField(
                                value = query,
                                onValueChange = { query = it },
                                textStyle = TextStyle(color = c.text, fontSize = 14.sp),
                                cursorBrush = SolidColor(c.accent),
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth()
                            )
                        }
                    }
                }
            }

            HorizontalDivider(color = c.border, thickness = 0.6.dp)

            Text(
                text = if (isBroadcast) "RECIPIENTS" else "CONTACTS",
                color = c.textMuted,
                fontSize = 11.sp,
                fontWeight = FontWeight.Bold,
                letterSpacing = 0.6.sp,
                modifier = Modifier.padding(horizontal = 16.dp, vertical = 10.dp)
            )

            LazyColumn(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth(),
                contentPadding = PaddingValues(bottom = 16.dp)
            ) {
                when {
                    loadingContacts -> {
                        item {
                            Row(
                                modifier = Modifier.fillMaxWidth().padding(24.dp),
                                horizontalArrangement = Arrangement.Center
                            ) {
                                CircularProgressIndicator(color = c.accent, modifier = Modifier.size(22.dp), strokeWidth = 2.dp)
                            }
                        }
                    }
                    displayUsers.isEmpty() -> {
                        item {
                            Text(
                                text = "No contacts in your chat list yet. Enter an exact username or mobile number above.",
                                color = c.textMuted,
                                fontSize = 13.sp,
                                modifier = Modifier.padding(horizontal = 16.dp, vertical = 12.dp)
                            )
                        }
                    }
                    else -> {
                        items(displayUsers, key = { it.id }) { u ->
                            val isSel = selected.any { it.id == u.id }
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .background(if (isSel) c.accentSoft.copy(alpha = 0.45f) else c.card)
                                    .clickable { toggleUser(u) }
                                    .padding(horizontal = 16.dp, vertical = 10.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                AvatarView(label = u.displayName, avatarPath = u.avatarUrl, api = api, size = 42.dp)
                                Spacer(Modifier.width(12.dp))
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(u.displayName, color = c.text, fontWeight = FontWeight.SemiBold, fontSize = 15.sp)
                                    Text("@${u.username}", color = c.textMuted, fontSize = 12.sp)
                                }
                                Checkbox(
                                    checked = isSel,
                                    onCheckedChange = { toggleUser(u) },
                                    colors = CheckboxDefaults.colors(checkedColor = c.accent)
                                )
                            }
                            HorizontalDivider(color = c.border.copy(alpha = 0.5f), thickness = 0.5.dp, modifier = Modifier.padding(start = 70.dp))
                        }
                    }
                }
            }
        }

        // Sticky Bottom Bar
        Surface(color = c.card, shadowElevation = 6.dp, modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.padding(horizontal = 16.dp, vertical = 12.dp)) {
                errorMsg?.let {
                    Text(it, color = c.danger, fontSize = 12.sp, modifier = Modifier.padding(bottom = 8.dp))
                }
                Button(
                    onClick = {
                        if (title.isBlank() || submitting) return@Button
                        submitting = true
                        errorMsg = null
                        val ids = selected.map { it.id }
                        scope.launch {
                            runCatching {
                                if (isBroadcast) api.createBroadcast(title.trim(), ids)
                                else api.createGroup(title.trim(), ids)
                            }
                                .onSuccess { onCreated(it) }
                                .onFailure { errorMsg = it.message ?: "Failed to create" }
                            submitting = false
                        }
                    },
                    enabled = title.isNotBlank() && !submitting && (!isBroadcast || selected.isNotEmpty()),
                    colors = ButtonDefaults.buttonColors(containerColor = c.accent),
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(48.dp)
                ) {
                    if (submitting) {
                        CircularProgressIndicator(color = Color.White, strokeWidth = 2.dp, modifier = Modifier.size(20.dp))
                    } else {
                        Icon(Icons.Default.Check, contentDescription = null, tint = Color.White, modifier = Modifier.size(18.dp))
                        Spacer(Modifier.width(8.dp))
                        Text(
                            text = if (isBroadcast) {
                                "Create Broadcast (${selected.size})"
                            } else {
                                "Create Group (${selected.size})"
                            },
                            color = Color.White,
                            fontWeight = FontWeight.Bold,
                            fontSize = 15.sp
                        )
                    }
                }
            }
        }
    }
}

/** Full dedicated screen for composing a 24h Text/Link/Photo Status with live visual canvas. */
@Composable
fun CreateStatusScreen(
    api: FuntimeApi,
    onBack: () -> Unit,
    onCreated: () -> Unit
) {
    BackHandler { onBack() }
    val c = LocalFuntimeColors.current
    val context = LocalContext.current
    val scope = rememberCoroutineScope()

    val statusPalette = remember {
        listOf(
            "#008069" to Color(0xFF008069),
            "#0284C7" to Color(0xFF0284C7),
            "#7C3AED" to Color(0xFF7C3AED),
            "#E11D48" to Color(0xFFE11D48),
            "#D97706" to Color(0xFFD97706),
            "#1E293B" to Color(0xFF1E293B)
        )
    }

    var mode by remember { mutableStateOf("text") }
    var textBody by remember { mutableStateOf("") }
    var linkUrl by remember { mutableStateOf("") }
    var bgHex by remember { mutableStateOf(statusPalette.first().first) }
    var pickedImage by remember { mutableStateOf<PickedFile?>(null) }
    var thumbBmp by remember { mutableStateOf<ImageBitmap?>(null) }
    var submitting by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    val activeColor = remember(bgHex) {
        statusPalette.firstOrNull { it.first == bgHex }?.second ?: Color(0xFF008069)
    }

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

    Column(
        modifier = Modifier
            .fillMaxSize()
            .statusBarsPadding()
            .bottomImeAndNavPadding()
            .background(c.surface)
    ) {
        ScreenTopBar(
            title = "Create Status",
            subtitle = "Visible to your contacts for 24 hours",
            onBack = onBack
        )

        Column(
            modifier = Modifier
                .weight(1f)
                .verticalScroll(rememberScrollState())
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            // Segmented Text vs Photo Switch
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(13.dp))
                    .background(c.card)
                    .border(1.dp, c.border, RoundedCornerShape(13.dp))
                    .padding(4.dp),
                horizontalArrangement = Arrangement.spacedBy(4.dp)
            ) {
                listOf(
                    Triple("text", "Text & Link", Icons.Default.TextFields),
                    Triple("image", "Photo", Icons.Default.Image)
                ).forEach { (k, label, icon) ->
                    val selected = mode == k
                    Row(
                        modifier = Modifier
                            .weight(1f)
                            .clip(RoundedCornerShape(10.dp))
                            .background(if (selected) c.accent else Color.Transparent)
                            .clickable { mode = k }
                            .padding(vertical = 10.dp),
                        horizontalArrangement = Arrangement.Center,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Icon(icon, contentDescription = null, tint = if (selected) Color.White else c.textMuted, modifier = Modifier.size(17.dp))
                        Spacer(Modifier.width(6.dp))
                        Text(label, color = if (selected) Color.White else c.textMuted, fontWeight = FontWeight.Bold, fontSize = 13.sp)
                    }
                }
            }

            // Live Visual Canvas Preview
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(220.dp)
                    .clip(RoundedCornerShape(20.dp))
                    .background(
                        if (mode == "image" && thumbBmp != null) Color(0xFF0B141A)
                        else activeColor
                    )
                    .clickable(enabled = mode == "image") { imagePicker.launch("image/*") },
                contentAlignment = Alignment.Center
            ) {
                if (mode == "image") {
                    if (thumbBmp != null) {
                        Image(
                            bitmap = thumbBmp!!,
                            contentDescription = "Selected photo",
                            modifier = Modifier.fillMaxSize(),
                            contentScale = ContentScale.Crop
                        )
                        Box(
                            modifier = Modifier
                                .align(Alignment.BottomEnd)
                                .padding(12.dp)
                                .clip(RoundedCornerShape(18.dp))
                                .background(Color.Black.copy(alpha = 0.6f))
                                .padding(horizontal = 12.dp, vertical = 6.dp)
                        ) {
                            Text("Change photo", color = Color.White, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                        }
                    } else {
                        Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Box(
                                modifier = Modifier
                                    .size(54.dp)
                                    .clip(CircleShape)
                                    .background(Color.White.copy(alpha = 0.16f)),
                                contentAlignment = Alignment.Center
                            ) {
                                Icon(Icons.Default.Image, contentDescription = null, tint = Color.White, modifier = Modifier.size(28.dp))
                            }
                            Text("Tap to pick a photo", color = Color.White, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                        }
                    }
                } else {
                    Box(
                        modifier = Modifier
                            .fillMaxSize()
                            .background(
                                Brush.verticalGradient(
                                    listOf(activeColor, activeColor.copy(alpha = 0.85f))
                                )
                            )
                            .padding(24.dp),
                        contentAlignment = Alignment.Center
                    ) {
                        Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(10.dp)) {
                            Text(
                                text = textBody.ifBlank { "Type your status update..." },
                                color = if (textBody.isBlank()) Color.White.copy(alpha = 0.6f) else Color.White,
                                fontSize = 20.sp,
                                fontWeight = FontWeight.Bold,
                                textAlign = TextAlign.Center,
                                maxLines = 4,
                                overflow = TextOverflow.Ellipsis
                            )
                            if (linkUrl.isNotBlank()) {
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                                    modifier = Modifier
                                        .clip(RoundedCornerShape(16.dp))
                                        .background(Color.White.copy(alpha = 0.92f))
                                        .padding(horizontal = 12.dp, vertical = 5.dp)
                                ) {
                                    Icon(Icons.Default.Link, contentDescription = null, tint = activeColor, modifier = Modifier.size(14.dp))
                                    Text(
                                        text = linkUrl,
                                        color = Color(0xFF111B21),
                                        fontSize = 11.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                }
                            }
                        }
                    }
                }
            }

            if (mode == "text") {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text("Background color", color = c.textMuted, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        statusPalette.forEach { (hex, col) ->
                            Box(
                                modifier = Modifier
                                    .size(30.dp)
                                    .clip(CircleShape)
                                    .background(col)
                                    .border(2.5.dp, if (bgHex == hex) c.text else Color.Transparent, CircleShape)
                                    .clickable { bgHex = hex }
                            )
                        }
                    }
                }
            }

            OutlinedTextField(
                value = textBody,
                onValueChange = { textBody = it },
                label = {
                    Text(
                        if (mode == "image") "Caption (optional)" else "Status Message",
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        softWrap = false
                    )
                },
                singleLine = true,
                colors = fullScreenFieldColors(),
                shape = RoundedCornerShape(13.dp),
                modifier = Modifier.fillMaxWidth()
            )

            OutlinedTextField(
                value = linkUrl,
                onValueChange = { linkUrl = it },
                label = { Text("Link URL (optional)", maxLines = 1, overflow = TextOverflow.Ellipsis, softWrap = false) },
                leadingIcon = { Icon(Icons.Default.Link, contentDescription = null, tint = c.accent) },
                singleLine = true,
                colors = fullScreenFieldColors(),
                shape = RoundedCornerShape(13.dp),
                modifier = Modifier.fillMaxWidth()
            )

            error?.let {
                Text(it, color = c.danger, fontSize = 12.sp, fontWeight = FontWeight.Medium)
            }
        }

        Surface(color = c.card, shadowElevation = 6.dp, modifier = Modifier.fillMaxWidth()) {
            Box(modifier = Modifier.padding(horizontal = 16.dp, vertical = 12.dp)) {
                Button(
                    enabled = !submitting,
                    onClick = {
                        if (submitting) return@Button
                        submitting = true
                        error = null
                        scope.launch {
                            try {
                                if (mode == "image") {
                                    val img = pickedImage ?: throw Exception("Choose a photo first")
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
                                        throw Exception("Enter status text or a link")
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
                    colors = ButtonDefaults.buttonColors(containerColor = c.accent),
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(48.dp)
                ) {
                    if (submitting) {
                        CircularProgressIndicator(color = Color.White, strokeWidth = 2.dp, modifier = Modifier.size(20.dp))
                    } else {
                        Icon(Icons.AutoMirrored.Filled.Send, contentDescription = null, tint = Color.White, modifier = Modifier.size(18.dp))
                        Spacer(Modifier.width(8.dp))
                        Text("Share Status", color = Color.White, fontWeight = FontWeight.Bold, fontSize = 15.sp)
                    }
                }
            }
        }
    }
}

/** Full dedicated screen for adding a member/recipient to an existing Group or Broadcast list. */
@Composable
fun AddMemberScreen(
    conversationId: Long,
    isBroadcast: Boolean,
    existingMemberIds: Set<Long>,
    api: FuntimeApi,
    onBack: () -> Unit,
    onUpdated: (Conversation) -> Unit
) {
    BackHandler { onBack() }
    val c = LocalFuntimeColors.current
    val scope = rememberCoroutineScope()
    var query by remember { mutableStateOf("") }
    var contacts by remember { mutableStateOf<List<User>>(emptyList()) }
    var exactResults by remember { mutableStateOf<List<User>>(emptyList()) }
    var addingId by remember { mutableStateOf<Long?>(null) }
    var errorMsg by remember { mutableStateOf<String?>(null) }

    LaunchedEffect(Unit) {
        runCatching { api.listContacts() }.onSuccess { contacts = it }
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

    val candidates = remember(contacts, exactResults, existingMemberIds) {
        (exactResults + contacts).distinctBy { it.id }.filterNot { it.id in existingMemberIds }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .statusBarsPadding()
            .bottomImeAndNavPadding()
            .background(c.surface)
    ) {
        ScreenTopBar(
            title = if (isBroadcast) "Add Recipient" else "Add Participant",
            subtitle = "From your chats or exact lookup",
            onBack = onBack
        )

        Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            OutlinedTextField(
                value = query,
                onValueChange = { query = it },
                label = { Text("Exact username or mobile...", maxLines = 1, overflow = TextOverflow.Ellipsis, softWrap = false) },
                leadingIcon = { Icon(Icons.Default.Search, contentDescription = null, tint = c.accent) },
                singleLine = true,
                colors = fullScreenFieldColors(),
                shape = RoundedCornerShape(13.dp),
                modifier = Modifier.fillMaxWidth()
            )
            errorMsg?.let { Text(it, color = c.danger, fontSize = 12.sp) }
        }

        LazyColumn(modifier = Modifier.weight(1f).fillMaxWidth()) {
            if (candidates.isEmpty()) {
                item {
                    Text(
                        text = "No new contacts available. Search an exact username or mobile above.",
                        color = c.textMuted,
                        fontSize = 13.sp,
                        modifier = Modifier.padding(16.dp)
                    )
                }
            } else {
                items(candidates, key = { it.id }) { u ->
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .background(c.card)
                            .clickable(enabled = addingId == null) {
                                addingId = u.id
                                errorMsg = null
                                scope.launch {
                                    runCatching { api.addGroupMember(conversationId, u.id) }
                                        .onSuccess { onUpdated(it) }
                                        .onFailure {
                                            errorMsg = it.message
                                            addingId = null
                                        }
                                }
                            }
                            .padding(horizontal = 16.dp, vertical = 12.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        AvatarView(label = u.displayName, avatarPath = u.avatarUrl, api = api, size = 42.dp)
                        Spacer(Modifier.width(12.dp))
                        Column(modifier = Modifier.weight(1f)) {
                            Text(u.displayName, color = c.text, fontWeight = FontWeight.SemiBold, fontSize = 15.sp)
                            Text("@${u.username}", color = c.textMuted, fontSize = 12.sp)
                        }
                        if (addingId == u.id) {
                            CircularProgressIndicator(color = c.accent, strokeWidth = 2.dp, modifier = Modifier.size(20.dp))
                        } else {
                            Box(
                                modifier = Modifier
                                    .clip(RoundedCornerShape(18.dp))
                                    .background(c.accentSoft)
                                    .padding(horizontal = 12.dp, vertical = 6.dp)
                            ) {
                                Text("Add", color = c.accent, fontWeight = FontWeight.Bold, fontSize = 12.sp)
                            }
                        }
                    }
                    HorizontalDivider(color = c.border.copy(alpha = 0.5f), thickness = 0.5.dp, modifier = Modifier.padding(start = 70.dp))
                }
            }
        }
    }
}

/** Full dedicated screen for forwarding selected messages to a conversation. */
@Composable
fun ForwardMessageScreen(
    conversations: List<Conversation>,
    currentUserId: Long,
    messageCount: Int,
    api: FuntimeApi,
    onBack: () -> Unit,
    onSelectTarget: (Long) -> Unit
) {
    BackHandler { onBack() }
    val c = LocalFuntimeColors.current
    var search by remember { mutableStateOf("") }
    val filtered = remember(conversations, search) {
        val q = search.trim().lowercase()
        if (q.isEmpty()) conversations
        else conversations.filter { it.displayTitle(currentUserId).lowercase().contains(q) }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .statusBarsPadding()
            .bottomImeAndNavPadding()
            .background(c.surface)
    ) {
        ScreenTopBar(
            title = "Forward to...",
            subtitle = "$messageCount message(s) selected",
            onBack = onBack
        )

        Box(modifier = Modifier.padding(14.dp)) {
            OutlinedTextField(
                value = search,
                onValueChange = { search = it },
                placeholder = { Text("Search chats...", maxLines = 1, overflow = TextOverflow.Ellipsis, softWrap = false) },
                leadingIcon = { Icon(Icons.Default.Search, contentDescription = null, tint = c.textMuted) },
                singleLine = true,
                colors = fullScreenFieldColors(),
                shape = RoundedCornerShape(13.dp),
                modifier = Modifier.fillMaxWidth()
            )
        }

        LazyColumn(modifier = Modifier.weight(1f).fillMaxWidth()) {
            items(filtered, key = { it.id }) { conv ->
                val title = conv.displayTitle(currentUserId)
                val peer = conv.peerMember(currentUserId)
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(c.card)
                        .clickable { onSelectTarget(conv.id) }
                        .padding(horizontal = 16.dp, vertical = 11.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    AvatarView(
                        label = title,
                        avatarPath = if (conv.type == "direct") peer?.avatarUrl else conv.avatarUrl,
                        api = api,
                        size = 42.dp,
                        isGroup = conv.type == "group" || conv.type == "broadcast"
                    )
                    Spacer(Modifier.width(12.dp))
                    Column(modifier = Modifier.weight(1f)) {
                        Text(title, color = c.text, fontWeight = FontWeight.SemiBold, fontSize = 15.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Text(
                            text = when (conv.type) {
                                "broadcast" -> "Broadcast list · ${conv.members.size} recipients"
                                "group" -> "Group · ${conv.members.size} members"
                                else -> "Direct message"
                            },
                            color = c.textMuted,
                            fontSize = 12.sp
                        )
                    }
                    Icon(Icons.AutoMirrored.Filled.Forward, contentDescription = "Send", tint = c.accent)
                }
                HorizontalDivider(color = c.border.copy(alpha = 0.5f), thickness = 0.5.dp, modifier = Modifier.padding(start = 70.dp))
            }
        }
    }
}
