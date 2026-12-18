package com.funtime.chat.ui.screens

import android.content.Intent
import android.net.Uri
import android.provider.Settings
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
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
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.automirrored.filled.Logout
import androidx.compose.material.icons.filled.AlternateEmail
import androidx.compose.material.icons.filled.CameraAlt
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.DarkMode
import androidx.compose.material.icons.filled.DeleteOutline
import androidx.compose.material.icons.filled.Email
import androidx.compose.material.icons.filled.ErrorOutline
import androidx.compose.material.icons.filled.LightMode
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.ManageAccounts
import androidx.compose.material.icons.filled.Notifications
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.Phone
import androidx.compose.material.icons.filled.Security
import androidx.compose.material.icons.filled.Visibility
import androidx.compose.material.icons.filled.VisibilityOff
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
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
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.funtime.chat.data.FuntimeApi
import com.funtime.chat.model.User
import com.funtime.chat.ui.components.AvatarView
import com.funtime.chat.ui.components.readPickedFile
import com.funtime.chat.ui.theme.LocalFuntimeColors
import com.funtime.chat.ui.theme.bottomImeAndNavPadding
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

@Composable
fun ProfileScreen(
    user: User,
    api: FuntimeApi,
    onToggleTheme: (Boolean) -> Unit,
    onUserUpdated: (User) -> Unit,
    onOpenAdminMembers: () -> Unit = {},
    onLogout: () -> Unit,
    onBack: () -> Unit
) {
    val c = LocalFuntimeColors.current
    val context = LocalContext.current
    val scope = rememberCoroutineScope()

    var subPage by remember { mutableStateOf("main") } // "main", "edit_profile", "security"

    BackHandler {
        if (subPage != "main") subPage = "main" else onBack()
    }

    var displayName by remember(user) { mutableStateOf(user.displayName) }
    var username by remember(user) { mutableStateOf(user.username) }
    var email by remember(user) { mutableStateOf(user.email.orEmpty()) }
    var mobile by remember(user) { mutableStateOf(user.mobile.orEmpty()) }

    var currentPw by remember { mutableStateOf("") }
    var newPw by remember { mutableStateOf("") }
    var showCurrentPw by remember { mutableStateOf(false) }
    var showNewPw by remember { mutableStateOf(false) }

    var busy by remember { mutableStateOf(false) }
    var toastMsg by remember { mutableStateOf<Pair<String, Boolean>?>(null) } // message to isError

    LaunchedEffect(toastMsg) {
        if (toastMsg != null) {
            delay(2500)
            toastMsg = null
        }
    }

    val avatarPicker = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { uri: Uri? ->
        if (uri == null) return@rememberLauncherForActivityResult
        scope.launch {
            busy = true
            try {
                val picked = readPickedFile(context, uri) ?: return@launch
                val updated = api.uploadAvatar(picked.name, picked.mimeType, picked.bytes)
                onUserUpdated(updated)
                toastMsg = "Profile photo updated" to false
            } catch (e: Exception) {
                toastMsg = (e.message ?: "Failed to upload photo") to true
            } finally {
                busy = false
            }
        }
    }

    val fieldColors = OutlinedTextFieldDefaults.colors(
        focusedBorderColor = c.accent,
        unfocusedBorderColor = c.border,
        focusedContainerColor = c.surface,
        unfocusedContainerColor = c.surface,
        focusedTextColor = c.text,
        unfocusedTextColor = c.text,
        focusedLabelColor = c.accent,
        unfocusedLabelColor = c.textMuted,
        cursorColor = c.accent
    )

    Box(
        modifier = Modifier
            .fillMaxSize()
            .statusBarsPadding()
            .bottomImeAndNavPadding()
            .background(c.surface)
    ) {
        Column(modifier = Modifier.fillMaxSize()) {
            // Minimal Clean App Bar
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(c.card)
                    .padding(horizontal = 6.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                IconButton(
                    onClick = { if (subPage != "main") subPage = "main" else onBack() },
                    modifier = Modifier.size(40.dp)
                ) {
                    Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Back", tint = c.text)
                }
                Spacer(Modifier.width(4.dp))
                Text(
                    text = when (subPage) {
                        "edit_profile" -> "Account Profile"
                        "security" -> "Security & Password"
                        else -> "Settings"
                    },
                    color = c.text,
                    fontSize = 18.sp,
                    fontWeight = FontWeight.Bold,
                    modifier = Modifier.weight(1f)
                )
                if (busy) {
                    CircularProgressIndicator(
                        color = c.accent,
                        strokeWidth = 2.dp,
                        modifier = Modifier
                            .padding(end = 14.dp)
                            .size(20.dp)
                    )
                }
            }
            HorizontalDivider(color = c.border, thickness = 0.6.dp)

            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(14.dp)
            ) {
                when (subPage) {
                    "main" -> {
                        // Minimal Identity Header Card
                        Surface(
                            color = c.card,
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Column(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = 20.dp, vertical = 20.dp),
                                horizontalAlignment = Alignment.CenterHorizontally
                            ) {
                                Box(contentAlignment = Alignment.BottomEnd) {
                                    AvatarView(
                                        label = user.displayName,
                                        avatarPath = user.avatarUrl,
                                        api = api,
                                        size = 84.dp
                                    )
                                    Box(
                                        modifier = Modifier
                                            .size(30.dp)
                                            .clip(CircleShape)
                                            .background(c.accent)
                                            .border(2.dp, c.card, CircleShape)
                                            .clickable(enabled = !busy) { avatarPicker.launch("image/*") },
                                        contentAlignment = Alignment.Center
                                    ) {
                                        Icon(
                                            Icons.Default.CameraAlt,
                                            contentDescription = "Change Photo",
                                            tint = Color.White,
                                            modifier = Modifier.size(15.dp)
                                        )
                                    }
                                }

                                Spacer(Modifier.height(12.dp))
                                Text(user.displayName, color = c.text, fontSize = 19.sp, fontWeight = FontWeight.Bold)
                                Spacer(Modifier.height(2.dp))
                                Text(
                                    text = buildString {
                                        append("@${user.username}")
                                        user.mobile?.let { append("  ·  $it") }
                                    },
                                    color = c.textMuted,
                                    fontSize = 13.sp
                                )

                                if (!user.avatarUrl.isNullOrBlank()) {
                                    Spacer(Modifier.height(8.dp))
                                    Row(
                                        verticalAlignment = Alignment.CenterVertically,
                                        modifier = Modifier
                                            .clip(RoundedCornerShape(14.dp))
                                            .clickable(enabled = !busy) {
                                                scope.launch {
                                                    busy = true
                                                    try {
                                                        onUserUpdated(api.updateProfile(avatarUrl = ""))
                                                        toastMsg = "Profile photo removed" to false
                                                    } catch (e: Exception) {
                                                        toastMsg = (e.message ?: "Failed") to true
                                                    } finally {
                                                        busy = false
                                                    }
                                                }
                                            }
                                            .padding(horizontal = 10.dp, vertical = 4.dp)
                                    ) {
                                        Icon(Icons.Default.DeleteOutline, contentDescription = null, tint = c.textMuted, modifier = Modifier.size(15.dp))
                                        Spacer(Modifier.width(4.dp))
                                        Text("Remove photo", color = c.textMuted, fontSize = 12.sp)
                                    }
                                }
                            }
                        }

                        // Grouped Settings Navigation Card
                        Surface(
                            shape = RoundedCornerShape(16.dp),
                            color = c.card,
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(horizontal = 16.dp)
                                .border(1.dp, c.border.copy(alpha = 0.7f), RoundedCornerShape(16.dp))
                        ) {
                            Column {
                                if (user.role == "admin") {
                                    SettingsNavRow(
                                        icon = Icons.Default.ManageAccounts,
                                        iconTint = c.accent,
                                        title = "Add & Manage Users",
                                        subtitle = "Create Admins, Full Users or Employees",
                                        onClick = onOpenAdminMembers
                                    )
                                    HorizontalDivider(color = c.border.copy(alpha = 0.6f), thickness = 0.5.dp, modifier = Modifier.padding(start = 60.dp))
                                }
                                SettingsNavRow(
                                    icon = Icons.Default.Person,
                                    iconTint = c.accent,
                                    title = "Account Profile",
                                    subtitle = "Name, username, email & mobile",
                                    onClick = { subPage = "edit_profile" }
                                )
                                HorizontalDivider(color = c.border.copy(alpha = 0.6f), thickness = 0.5.dp, modifier = Modifier.padding(start = 60.dp))
                                SettingsNavRow(
                                    icon = Icons.Default.Security,
                                    iconTint = c.textMuted,
                                    title = "Security & Password",
                                    subtitle = "Change your login password",
                                    onClick = { subPage = "security" }
                                )
                                HorizontalDivider(color = c.border.copy(alpha = 0.6f), thickness = 0.5.dp, modifier = Modifier.padding(start = 60.dp))
                                SettingsNavRow(
                                    icon = Icons.Default.Notifications,
                                    iconTint = c.textMuted,
                                    title = "Notifications",
                                    subtitle = "Open Android notification settings",
                                    onClick = {
                                        runCatching {
                                            val intent = Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).apply {
                                                putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
                                            }
                                            context.startActivity(intent)
                                        }.onFailure {
                                            val fallback = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
                                                data = Uri.fromParts("package", context.packageName, null)
                                            }
                                            context.startActivity(fallback)
                                        }
                                    }
                                )
                            }
                        }

                        // Theme Selector Card
                        Surface(
                            shape = RoundedCornerShape(16.dp),
                            color = c.card,
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(horizontal = 16.dp)
                                .border(1.dp, c.border.copy(alpha = 0.7f), RoundedCornerShape(16.dp))
                        ) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(16.dp),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text("Theme", fontWeight = FontWeight.SemiBold, fontSize = 15.sp, color = c.text)
                                    Text("Light or Dark appearance", fontSize = 12.sp, color = c.textMuted)
                                }
                                Row(
                                    modifier = Modifier
                                        .clip(RoundedCornerShape(10.dp))
                                        .background(c.surfaceAlt)
                                        .padding(4.dp)
                                ) {
                                    listOf(false to "Light", true to "Dark").forEach { (dark, label) ->
                                        val selected = c.isDark == dark
                                        Row(
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(5.dp),
                                            modifier = Modifier
                                                .clip(RoundedCornerShape(8.dp))
                                                .background(if (selected) c.card else Color.Transparent)
                                                .clickable { onToggleTheme(dark) }
                                                .padding(horizontal = 12.dp, vertical = 7.dp)
                                        ) {
                                            Icon(
                                                if (dark) Icons.Default.DarkMode else Icons.Default.LightMode,
                                                contentDescription = null,
                                                tint = if (selected) c.text else c.textMuted,
                                                modifier = Modifier.size(15.dp)
                                            )
                                            Text(
                                                text = label,
                                                fontSize = 12.sp,
                                                fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
                                                color = if (selected) c.text else c.textMuted
                                            )
                                        }
                                    }
                                }
                            }
                        }

                        // Sign Out
                        OutlinedButton(
                            onClick = onLogout,
                            shape = RoundedCornerShape(14.dp),
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(horizontal = 16.dp)
                                .height(48.dp)
                        ) {
                            Icon(Icons.AutoMirrored.Filled.Logout, contentDescription = null, tint = c.danger, modifier = Modifier.size(18.dp))
                            Spacer(Modifier.width(8.dp))
                            Text("Sign Out", color = c.danger, fontWeight = FontWeight.Bold)
                        }
                    }

                    "edit_profile" -> {
                        Surface(
                            shape = RoundedCornerShape(16.dp),
                            color = c.card,
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(16.dp)
                                .border(1.dp, c.border.copy(alpha = 0.7f), RoundedCornerShape(16.dp))
                        ) {
                            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                                Text("Personal Information", fontWeight = FontWeight.Bold, fontSize = 16.sp, color = c.text)

                                OutlinedTextField(
                                    value = displayName,
                                    onValueChange = { displayName = it },
                                    label = { Text("Full Name", maxLines = 1, overflow = TextOverflow.Ellipsis, softWrap = false) },
                                    leadingIcon = { Icon(Icons.Default.Person, contentDescription = null, tint = c.textMuted) },
                                    singleLine = true,
                                    colors = fieldColors,
                                    shape = RoundedCornerShape(13.dp),
                                    modifier = Modifier.fillMaxWidth()
                                )

                                OutlinedTextField(
                                    value = username,
                                    onValueChange = { username = it },
                                    label = { Text("Username", maxLines = 1, overflow = TextOverflow.Ellipsis, softWrap = false) },
                                    leadingIcon = { Icon(Icons.Default.AlternateEmail, contentDescription = null, tint = c.textMuted) },
                                    singleLine = true,
                                    colors = fieldColors,
                                    shape = RoundedCornerShape(13.dp),
                                    modifier = Modifier.fillMaxWidth()
                                )

                                OutlinedTextField(
                                    value = email,
                                    onValueChange = { email = it },
                                    label = { Text("Email (Optional)", maxLines = 1, overflow = TextOverflow.Ellipsis, softWrap = false) },
                                    leadingIcon = { Icon(Icons.Default.Email, contentDescription = null, tint = c.textMuted) },
                                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email),
                                    singleLine = true,
                                    colors = fieldColors,
                                    shape = RoundedCornerShape(13.dp),
                                    modifier = Modifier.fillMaxWidth()
                                )

                                OutlinedTextField(
                                    value = mobile,
                                    onValueChange = { mobile = it },
                                    label = { Text("Mobile Number", maxLines = 1, overflow = TextOverflow.Ellipsis, softWrap = false) },
                                    leadingIcon = { Icon(Icons.Default.Phone, contentDescription = null, tint = c.textMuted) },
                                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone),
                                    singleLine = true,
                                    colors = fieldColors,
                                    shape = RoundedCornerShape(13.dp),
                                    modifier = Modifier.fillMaxWidth()
                                )

                                Spacer(Modifier.height(4.dp))

                                Button(
                                    onClick = {
                                        scope.launch {
                                            busy = true
                                            try {
                                                val updated = api.updateProfile(
                                                    displayName = displayName.trim(),
                                                    username = username.trim(),
                                                    email = email.trim(),
                                                    mobile = mobile.trim().takeIf { it.isNotEmpty() }
                                                )
                                                onUserUpdated(updated)
                                                toastMsg = "Profile details saved" to false
                                                subPage = "main"
                                            } catch (e: Exception) {
                                                toastMsg = (e.message ?: "Failed to update profile") to true
                                            } finally {
                                                busy = false
                                            }
                                        }
                                    },
                                    enabled = !busy && displayName.isNotBlank() && username.isNotBlank(),
                                    colors = ButtonDefaults.buttonColors(containerColor = c.accent),
                                    shape = RoundedCornerShape(13.dp),
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .height(48.dp)
                                ) {
                                    Text("Save Changes", color = Color.White, fontWeight = FontWeight.Bold)
                                }
                            }
                        }
                    }

                    "security" -> {
                        Surface(
                            shape = RoundedCornerShape(16.dp),
                            color = c.card,
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(16.dp)
                                .border(1.dp, c.border.copy(alpha = 0.7f), RoundedCornerShape(16.dp))
                        ) {
                            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                                Text("Change Password", fontWeight = FontWeight.Bold, fontSize = 16.sp, color = c.text)
                                Text("Choose a strong password of at least 6 characters.", color = c.textMuted, fontSize = 12.sp)

                                OutlinedTextField(
                                    value = currentPw,
                                    onValueChange = { currentPw = it },
                                    label = { Text("Current Password", maxLines = 1, overflow = TextOverflow.Ellipsis, softWrap = false) },
                                    leadingIcon = { Icon(Icons.Default.Lock, contentDescription = null, tint = c.textMuted) },
                                    trailingIcon = {
                                        IconButton(onClick = { showCurrentPw = !showCurrentPw }) {
                                            Icon(if (showCurrentPw) Icons.Default.VisibilityOff else Icons.Default.Visibility, contentDescription = null, tint = c.textMuted)
                                        }
                                    },
                                    visualTransformation = if (showCurrentPw) VisualTransformation.None else PasswordVisualTransformation(),
                                    singleLine = true,
                                    colors = fieldColors,
                                    shape = RoundedCornerShape(13.dp),
                                    modifier = Modifier.fillMaxWidth()
                                )

                                OutlinedTextField(
                                    value = newPw,
                                    onValueChange = { newPw = it },
                                    label = { Text("New Password", maxLines = 1, overflow = TextOverflow.Ellipsis, softWrap = false) },
                                    leadingIcon = { Icon(Icons.Default.Lock, contentDescription = null, tint = c.textMuted) },
                                    trailingIcon = {
                                        IconButton(onClick = { showNewPw = !showNewPw }) {
                                            Icon(if (showNewPw) Icons.Default.VisibilityOff else Icons.Default.Visibility, contentDescription = null, tint = c.textMuted)
                                        }
                                    },
                                    visualTransformation = if (showNewPw) VisualTransformation.None else PasswordVisualTransformation(),
                                    singleLine = true,
                                    colors = fieldColors,
                                    shape = RoundedCornerShape(13.dp),
                                    modifier = Modifier.fillMaxWidth()
                                )

                                Button(
                                    onClick = {
                                        scope.launch {
                                            busy = true
                                            try {
                                                api.changePassword(currentPw, newPw)
                                                currentPw = ""
                                                newPw = ""
                                                toastMsg = "Password updated" to false
                                                subPage = "main"
                                            } catch (e: Exception) {
                                                toastMsg = (e.message ?: "Failed to update password") to true
                                            } finally {
                                                busy = false
                                            }
                                        }
                                    },
                                    enabled = !busy && currentPw.isNotEmpty() && newPw.length >= 6,
                                    colors = ButtonDefaults.buttonColors(containerColor = c.accent),
                                    shape = RoundedCornerShape(13.dp),
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .height(48.dp)
                                ) {
                                    Text("Update Password", color = Color.White, fontWeight = FontWeight.Bold)
                                }
                            }
                        }
                    }
                }

                Spacer(Modifier.height(36.dp))
            }
        }

        // Translucent Bottom Floating Toast Pill
        AnimatedVisibility(
            visible = toastMsg != null,
            enter = fadeIn(),
            exit = fadeOut(),
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .padding(horizontal = 24.dp, vertical = 22.dp)
        ) {
            toastMsg?.let { (text, isErr) ->
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    modifier = Modifier
                        .clip(RoundedCornerShape(24.dp))
                        .background(if (isErr) Color(0xDC9F1239) else Color(0xCC111B21))
                        .padding(horizontal = 16.dp, vertical = 10.dp)
                ) {
                    Icon(
                        imageVector = if (isErr) Icons.Default.ErrorOutline else Icons.Default.CheckCircle,
                        contentDescription = null,
                        tint = if (isErr) Color.White else Color(0xFF4ADE80),
                        modifier = Modifier.size(17.dp)
                    )
                    Text(
                        text = text,
                        color = Color.White,
                        fontSize = 13.sp,
                        fontWeight = FontWeight.Medium
                    )
                }
            }
        }
    }
}

@Composable
private fun SettingsNavRow(
    icon: ImageVector,
    iconTint: Color,
    title: String,
    subtitle: String,
    onClick: () -> Unit
) {
    val c = LocalFuntimeColors.current
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clickable { onClick() }
            .padding(horizontal = 16.dp, vertical = 14.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        Box(
            modifier = Modifier
                .size(36.dp)
                .clip(RoundedCornerShape(10.dp))
                .background(c.surfaceAlt),
            contentAlignment = Alignment.Center
        ) {
            Icon(icon, contentDescription = null, tint = iconTint, modifier = Modifier.size(19.dp))
        }
        Column(modifier = Modifier.weight(1f)) {
            Text(title, color = c.text, fontWeight = FontWeight.SemiBold, fontSize = 15.sp)
            Text(subtitle, color = c.textMuted, fontSize = 12.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, contentDescription = null, tint = c.textMuted)
    }
}
