package com.funtime.chat.ui.screens

import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.AdminPanelSettings
import androidx.compose.material.icons.filled.CameraAlt
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.PersonAdd
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import com.funtime.chat.data.FuntimeApi
import com.funtime.chat.model.Conversation
import com.funtime.chat.model.User
import com.funtime.chat.model.displayTitle
import com.funtime.chat.ui.components.AvatarView
import com.funtime.chat.ui.components.readPickedFile
import com.funtime.chat.ui.theme.LocalFuntimeColors
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

@Composable
fun GroupSettingsScreen(
    currentUser: User,
    conversation: Conversation,
    api: FuntimeApi,
    onConversationUpdated: (Conversation) -> Unit,
    onLeftOrDeleted: (Long) -> Unit,
    onBack: () -> Unit
) {
    val c = LocalFuntimeColors.current
    val context = LocalContext.current
    val scope = rememberCoroutineScope()

    val isBroadcast = conversation.type == "broadcast"
    val myMember = conversation.members.firstOrNull { it.userId == currentUser.id }
    val isAdmin = myMember?.role == "admin"

    var title by remember(conversation.id, conversation.title) { mutableStateOf(conversation.title.orEmpty()) }
    var description by remember(conversation.id, conversation.description) { mutableStateOf(conversation.description.orEmpty()) }
    var busy by remember { mutableStateOf(false) }
    var notice by remember { mutableStateOf<String?>(null) }
    var error by remember { mutableStateOf<String?>(null) }

    var addMemberOpen by remember { mutableStateOf(false) }
    var contacts by remember { mutableStateOf<List<User>>(emptyList()) }
    var exactQuery by remember { mutableStateOf("") }
    var exactResults by remember { mutableStateOf<List<User>>(emptyList()) }

    val iconPicker = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { uri: Uri? ->
        if (uri == null) return@rememberLauncherForActivityResult
        scope.launch {
            busy = true
            error = null
            notice = null
            try {
                val picked = readPickedFile(context, uri) ?: throw Exception("Could not read image")
                val updated = api.uploadConversationAvatar(conversation.id, picked.name, picked.mimeType, picked.bytes)
                onConversationUpdated(updated)
                notice = if (isBroadcast) "Broadcast icon updated" else "Group icon updated"
            } catch (e: Exception) {
                error = e.message ?: "Icon upload failed"
            } finally {
                busy = false
            }
        }
    }

    LaunchedEffect(addMemberOpen) {
        if (addMemberOpen) {
            runCatching { api.listContacts() }.onSuccess { contacts = it }
        }
    }

    LaunchedEffect(exactQuery) {
        val q = exactQuery.trim()
        if (q.isEmpty()) {
            exactResults = emptyList()
            return@LaunchedEffect
        }
        delay(220)
        runCatching { api.searchUsers(q, exact = true) }
            .onSuccess { exactResults = it }
            .onFailure { exactResults = emptyList() }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(c.surface)
            .systemBarsPadding()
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
                text = if (isBroadcast) "Broadcast Info" else "Group Settings",
                color = c.headerText,
                fontSize = 18.sp,
                fontWeight = FontWeight.Bold,
                modifier = Modifier.weight(1f)
            )
            if (isAdmin) {
                IconButton(onClick = { addMemberOpen = true }) {
                    Icon(Icons.Default.PersonAdd, contentDescription = "Add Member", tint = c.headerText)
                }
            }
        }

        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            // Group / Broadcast Icon + Basic Info
            Surface(
                shape = RoundedCornerShape(16.dp),
                color = c.card,
                shadowElevation = 1.dp,
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(
                    modifier = Modifier.padding(16.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Box(contentAlignment = Alignment.BottomEnd) {
                        AvatarView(
                            label = conversation.displayTitle(currentUser.id),
                            avatarPath = conversation.avatarUrl,
                            api = api,
                            size = 84.dp,
                            isGroup = true
                        )
                        if (isAdmin) {
                            Box(
                                modifier = Modifier
                                    .size(30.dp)
                                    .clip(CircleShape)
                                    .background(c.accent)
                                    .border(2.dp, Color.White, CircleShape)
                                    .clickable(enabled = !busy) { iconPicker.launch("image/*") },
                                contentAlignment = Alignment.Center
                            ) {
                                Icon(Icons.Default.CameraAlt, contentDescription = "Group Icon", tint = Color.White, modifier = Modifier.size(16.dp))
                            }
                        }
                    }

                    Text(
                        text = conversation.displayTitle(currentUser.id),
                        fontWeight = FontWeight.Bold,
                        fontSize = 18.sp,
                        color = c.text
                    )

                    if (isAdmin) {
                        OutlinedTextField(
                            value = title,
                            onValueChange = { title = it },
                            label = { Text("Title", maxLines = 1, overflow = TextOverflow.Ellipsis, softWrap = false) },
                            singleLine = true,
                            shape = RoundedCornerShape(12.dp),
                            modifier = Modifier.fillMaxWidth()
                        )
                        if (!isBroadcast) {
                            OutlinedTextField(
                                value = description,
                                onValueChange = { description = it },
                                label = { Text("Description", maxLines = 1, overflow = TextOverflow.Ellipsis, softWrap = false) },
                                singleLine = true,
                                shape = RoundedCornerShape(12.dp),
                                modifier = Modifier.fillMaxWidth()
                            )
                        }
                        Button(
                            onClick = {
                                if (title.isBlank() || busy) return@Button
                                scope.launch {
                                    busy = true
                                    error = null
                                    notice = null
                                    try {
                                        val updated = api.updateConversation(
                                            convId = conversation.id,
                                            title = title.trim(),
                                            description = description.trim()
                                        )
                                        onConversationUpdated(updated)
                                        notice = "Saved changes"
                                    } catch (e: Exception) {
                                        error = e.message ?: "Update failed"
                                    } finally {
                                        busy = false
                                    }
                                }
                            },
                            enabled = title.isNotBlank() && !busy,
                            colors = ButtonDefaults.buttonColors(containerColor = c.accent),
                            shape = RoundedCornerShape(12.dp),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            if (busy) {
                                CircularProgressIndicator(color = Color.White, strokeWidth = 2.dp, modifier = Modifier.size(18.dp))
                            } else {
                                Text("Save Details", color = Color.White, fontWeight = FontWeight.Bold)
                            }
                        }
                    } else if (!conversation.description.isNullOrBlank()) {
                        Text(conversation.description, color = c.textMuted, fontSize = 13.sp)
                    }
                }
            }

            if (isAdmin && !isBroadcast) {
                Surface(
                    shape = RoundedCornerShape(16.dp),
                    color = c.card,
                    shadowElevation = 1.dp,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 16.dp, vertical = 12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        Icon(Icons.Default.Lock, contentDescription = null, tint = Color(0xFFD97706))
                        Column(modifier = Modifier.weight(1f)) {
                            Text("Only Admins Can Post", fontWeight = FontWeight.SemiBold, fontSize = 14.sp, color = c.text)
                            Text("Restrict messaging to group admins", fontSize = 12.sp, color = c.textMuted)
                        }
                        Switch(
                            checked = conversation.onlyAdminsPost,
                            onCheckedChange = { checked ->
                                scope.launch {
                                    runCatching { api.updateConversation(conversation.id, onlyAdminsPost = checked) }
                                        .onSuccess { onConversationUpdated(it) }
                                        .onFailure { error = it.message }
                                }
                            },
                            colors = SwitchDefaults.colors(checkedTrackColor = c.accent)
                        )
                    }
                }
            }

            notice?.let { Text(it, color = c.accent, fontSize = 12.sp, fontWeight = FontWeight.SemiBold) }
            error?.let { Text(it, color = c.danger, fontSize = 12.sp, fontWeight = FontWeight.SemiBold) }

            // Members / Recipients List (NO mobile numbers shown)
            val listMembers = if (isBroadcast) {
                conversation.members.filter { it.userId != currentUser.id }
            } else {
                conversation.members
            }

            Surface(
                shape = RoundedCornerShape(16.dp),
                color = c.card,
                shadowElevation = 1.dp,
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            text = if (isBroadcast) "Recipients (${listMembers.size})" else "Participants (${listMembers.size})",
                            fontWeight = FontWeight.Bold,
                            fontSize = 14.sp,
                            color = c.text
                        )
                        if (isAdmin) {
                            Text(
                                text = "+ Add",
                                color = c.accent,
                                fontWeight = FontWeight.Bold,
                                fontSize = 13.sp,
                                modifier = Modifier
                                    .clip(RoundedCornerShape(8.dp))
                                    .clickable { addMemberOpen = true }
                                    .padding(horizontal = 8.dp, vertical = 4.dp)
                            )
                        }
                    }

                    listMembers.forEach { m ->
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(12.dp))
                                .background(c.surfaceAlt)
                                .padding(horizontal = 10.dp, vertical = 9.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            AvatarView(
                                label = m.displayName,
                                avatarPath = m.avatarUrl,
                                api = api,
                                size = 38.dp,
                                online = m.online
                            )
                            Column(modifier = Modifier.weight(1f)) {
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                                ) {
                                    Text(
                                        text = if (m.userId == currentUser.id) "${m.displayName} (You)" else m.displayName,
                                        color = c.text,
                                        fontWeight = FontWeight.SemiBold,
                                        fontSize = 13.sp,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                    if (!isBroadcast && m.role == "admin") {
                                        Text(
                                            text = "Admin",
                                            color = c.accent,
                                            fontSize = 10.sp,
                                            fontWeight = FontWeight.Bold,
                                            modifier = Modifier
                                                .clip(RoundedCornerShape(6.dp))
                                                .background(c.accentSoft)
                                                .padding(horizontal = 6.dp, vertical = 1.dp)
                                        )
                                    }
                                }
                                Text("@${m.username}", color = c.textMuted, fontSize = 11.sp)
                            }

                            if (isAdmin && m.userId != currentUser.id) {
                                if (!isBroadcast) {
                                    IconButton(
                                        onClick = {
                                            val nextRole = if (m.role == "admin") "member" else "admin"
                                            scope.launch {
                                                runCatching { api.updateGroupMemberRole(conversation.id, m.userId, nextRole) }
                                                    .onSuccess { onConversationUpdated(it) }
                                                    .onFailure { error = it.message }
                                            }
                                        },
                                        modifier = Modifier.size(32.dp)
                                    ) {
                                        Icon(
                                            Icons.Default.AdminPanelSettings,
                                            contentDescription = if (m.role == "admin") "Remove Admin" else "Make Admin",
                                            tint = if (m.role == "admin") c.accent else c.textMuted,
                                            modifier = Modifier.size(19.dp)
                                        )
                                    }
                                }
                                IconButton(
                                    onClick = {
                                        scope.launch {
                                            runCatching { api.removeGroupMember(conversation.id, m.userId) }
                                                .onSuccess {
                                                    val updated = conversation.copy(
                                                        members = conversation.members.filterNot { it.userId == m.userId }
                                                    )
                                                    onConversationUpdated(updated)
                                                }
                                                .onFailure { error = it.message }
                                        }
                                    },
                                    modifier = Modifier.size(32.dp)
                                ) {
                                    Icon(Icons.Default.Delete, contentDescription = "Remove", tint = c.danger, modifier = Modifier.size(18.dp))
                                }
                            }
                        }
                    }
                }
            }

            if (!isBroadcast) {
                OutlinedButton(
                    onClick = {
                        scope.launch {
                            runCatching { api.removeGroupMember(conversation.id, currentUser.id) }
                                .onSuccess { onLeftOrDeleted(conversation.id) }
                                .onFailure { error = it.message }
                        }
                    },
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text("Exit Group", color = c.danger, fontWeight = FontWeight.Bold)
                }
            }
        }
    }

    if (addMemberOpen) {
        val existingIds = conversation.members.map { it.userId }.toSet()
        val candidates = (exactResults + contacts)
            .distinctBy { it.id }
            .filterNot { it.id in existingIds }

        Dialog(onDismissRequest = { addMemberOpen = false }, properties = DialogProperties(usePlatformDefaultWidth = false)) {
            Surface(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(16.dp),
                shape = RoundedCornerShape(18.dp),
                color = c.card
            ) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            text = if (isBroadcast) "Add Recipient" else "Add Member",
                            fontWeight = FontWeight.Bold,
                            fontSize = 16.sp,
                            color = c.text
                        )
                        IconButton(onClick = { addMemberOpen = false }) {
                            Icon(Icons.Default.Close, contentDescription = "Close", tint = c.textMuted)
                        }
                    }

                    OutlinedTextField(
                        value = exactQuery,
                        onValueChange = { exactQuery = it },
                        placeholder = {
                            Text(
                                "Exact username or mobile...",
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

                    LazyColumn(modifier = Modifier.heightIn(max = 260.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        items(candidates, key = { it.id }) { u ->
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(c.surfaceAlt)
                                    .clickable {
                                        scope.launch {
                                            runCatching { api.addGroupMember(conversation.id, u.id) }
                                                .onSuccess {
                                                    onConversationUpdated(it)
                                                    addMemberOpen = false
                                                }
                                                .onFailure { error = it.message }
                                        }
                                    }
                                    .padding(horizontal = 12.dp, vertical = 10.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween
                            ) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(u.displayName, color = c.text, fontWeight = FontWeight.Medium, fontSize = 13.sp)
                                    Text("@${u.username}", color = c.textMuted, fontSize = 11.sp)
                                }
                                Text("+ Add", color = c.accent, fontWeight = FontWeight.Bold, fontSize = 12.sp)
                            }
                        }
                    }
                }
            }
        }
    }
}
