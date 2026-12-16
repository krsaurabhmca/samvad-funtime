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
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.systemBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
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
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.Phone
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.funtime.chat.data.FuntimeApi
import com.funtime.chat.model.User
import com.funtime.chat.ui.components.AvatarView
import com.funtime.chat.ui.components.readPickedFile
import com.funtime.chat.ui.theme.LocalFuntimeColors
import kotlinx.coroutines.launch

@Composable
fun ProfileScreen(
    user: User,
    api: FuntimeApi,
    onToggleTheme: (Boolean) -> Unit,
    onUserUpdated: (User) -> Unit,
    onLogout: () -> Unit,
    onBack: () -> Unit
) {
    val c = LocalFuntimeColors.current
    val context = LocalContext.current
    val scope = rememberCoroutineScope()

    var displayName by remember(user) { mutableStateOf(user.displayName) }
    var username by remember(user) { mutableStateOf(user.username) }
    var email by remember(user) { mutableStateOf(user.email.orEmpty()) }
    var mobile by remember(user) { mutableStateOf(user.mobile.orEmpty()) }
    var currentPw by remember { mutableStateOf("") }
    var newPw by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var notice by remember { mutableStateOf<String?>(null) }
    var error by remember { mutableStateOf<String?>(null) }

    val avatarPicker = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { uri: Uri? ->
        if (uri == null) return@rememberLauncherForActivityResult
        scope.launch {
            busy = true
            error = null
            notice = null
            try {
                val picked = readPickedFile(context, uri) ?: return@launch
                val updated = api.uploadAvatar(picked.name, picked.mimeType, picked.bytes)
                onUserUpdated(updated)
                notice = "Profile photo updated."
            } catch (e: Exception) {
                error = e.message ?: "Failed to upload photo"
            } finally {
                busy = false
            }
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(c.surface)
            .systemBarsPadding()
    ) {
        // Top App Bar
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
                text = "Profile & Account",
                color = c.headerText,
                fontSize = 18.sp,
                fontWeight = FontWeight.Bold,
                modifier = Modifier.weight(1f)
            )
            if (busy) {
                CircularProgressIndicator(
                    color = c.headerText,
                    strokeWidth = 2.dp,
                    modifier = Modifier
                        .padding(end = 14.dp)
                        .size(20.dp)
                )
            }
        }

        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState()),
            verticalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            // Hero Header Card
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(
                        Brush.verticalGradient(
                            colors = listOf(c.headerBg, c.headerBg.copy(alpha = 0.88f))
                        )
                    )
                    .padding(top = 8.dp, bottom = 24.dp, start = 20.dp, end = 20.dp),
                contentAlignment = Alignment.Center
            ) {
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    Box(contentAlignment = Alignment.BottomEnd) {
                        Box(
                            modifier = Modifier
                                .border(3.dp, Color.White.copy(alpha = 0.85f), CircleShape)
                                .padding(3.dp)
                        ) {
                            AvatarView(
                                label = user.displayName,
                                avatarPath = user.avatarUrl,
                                api = api,
                                size = 92.dp
                            )
                        }
                        Box(
                            modifier = Modifier
                                .size(34.dp)
                                .clip(CircleShape)
                                .background(c.headerAccent)
                                .border(2.dp, Color.White, CircleShape)
                                .clickable(enabled = !busy) { avatarPicker.launch("image/*") },
                            contentAlignment = Alignment.Center
                        ) {
                            Icon(
                                Icons.Default.CameraAlt,
                                contentDescription = "Change Photo",
                                tint = Color.White,
                                modifier = Modifier.size(18.dp)
                            )
                        }
                    }

                    Spacer(Modifier.height(12.dp))
                    Text(
                        text = user.displayName,
                        color = c.headerText,
                        fontSize = 20.sp,
                        fontWeight = FontWeight.Bold
                    )
                    Spacer(Modifier.height(4.dp))
                    Row(
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Box(
                            modifier = Modifier
                                .clip(RoundedCornerShape(20.dp))
                                .background(Color.White.copy(alpha = 0.16f))
                                .padding(horizontal = 10.dp, vertical = 4.dp)
                        ) {
                            Text("@${user.username}", color = Color.White, fontSize = 12.sp, fontWeight = FontWeight.Medium)
                        }
                        user.mobile?.let { mob ->
                            Box(
                                modifier = Modifier
                                    .clip(RoundedCornerShape(20.dp))
                                    .background(Color.White.copy(alpha = 0.16f))
                                    .padding(horizontal = 10.dp, vertical = 4.dp)
                            ) {
                                Text(mob, color = Color.White, fontSize = 12.sp, fontWeight = FontWeight.Medium)
                            }
                        }
                    }

                    if (!user.avatarUrl.isNullOrBlank()) {
                        Spacer(Modifier.height(8.dp))
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            modifier = Modifier
                                .clip(RoundedCornerShape(16.dp))
                                .clickable(enabled = !busy) {
                                    scope.launch {
                                        busy = true
                                        error = null
                                        notice = null
                                        try {
                                            onUserUpdated(api.updateProfile(avatarUrl = ""))
                                            notice = "Profile photo removed."
                                        } catch (e: Exception) {
                                            error = e.message
                                        } finally {
                                            busy = false
                                        }
                                    }
                                }
                                .padding(horizontal = 10.dp, vertical = 4.dp)
                        ) {
                            Icon(Icons.Default.DeleteOutline, contentDescription = null, tint = Color.White.copy(alpha = 0.85f), modifier = Modifier.size(15.dp))
                            Spacer(Modifier.width(4.dp))
                            Text("Remove photo", color = Color.White.copy(alpha = 0.85f), fontSize = 12.sp)
                        }
                    }
                }
            }

            // Status Banner
            notice?.let {
                Surface(
                    shape = RoundedCornerShape(12.dp),
                    color = c.accentSoft,
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 16.dp)
                ) {
                    Row(
                        modifier = Modifier.padding(12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Icon(Icons.Default.CheckCircle, contentDescription = null, tint = c.accent, modifier = Modifier.size(18.dp))
                        Text(it, color = c.accent, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                    }
                }
            }

            error?.let {
                Surface(
                    shape = RoundedCornerShape(12.dp),
                    color = c.danger.copy(alpha = 0.12f),
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 16.dp)
                ) {
                    Row(
                        modifier = Modifier.padding(12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Icon(Icons.Default.ErrorOutline, contentDescription = null, tint = c.danger, modifier = Modifier.size(18.dp))
                        Text(it, color = c.danger, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                    }
                }
            }

            // Card 1: Account Details
            Surface(
                shape = RoundedCornerShape(16.dp),
                color = c.card,
                shadowElevation = 1.dp,
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp)
            ) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text("Account Details", fontWeight = FontWeight.Bold, fontSize = 15.sp, color = c.text)

                    OutlinedTextField(
                        value = displayName,
                        onValueChange = { displayName = it },
                        label = { Text("Full Name", maxLines = 1, overflow = TextOverflow.Ellipsis, softWrap = false) },
                        leadingIcon = { Icon(Icons.Default.Person, contentDescription = null, tint = c.accent) },
                        singleLine = true,
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier.fillMaxWidth()
                    )

                    OutlinedTextField(
                        value = username,
                        onValueChange = { username = it },
                        label = { Text("Username", maxLines = 1, overflow = TextOverflow.Ellipsis, softWrap = false) },
                        leadingIcon = { Icon(Icons.Default.AlternateEmail, contentDescription = null, tint = c.accent) },
                        singleLine = true,
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier.fillMaxWidth()
                    )

                    OutlinedTextField(
                        value = email,
                        onValueChange = { email = it },
                        label = { Text("Email (Optional)", maxLines = 1, overflow = TextOverflow.Ellipsis, softWrap = false) },
                        leadingIcon = { Icon(Icons.Default.Email, contentDescription = null, tint = c.accent) },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email),
                        singleLine = true,
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier.fillMaxWidth()
                    )

                    OutlinedTextField(
                        value = mobile,
                        onValueChange = { mobile = it },
                        label = { Text("Mobile Number", maxLines = 1, overflow = TextOverflow.Ellipsis, softWrap = false) },
                        leadingIcon = { Icon(Icons.Default.Phone, contentDescription = null, tint = c.accent) },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone),
                        singleLine = true,
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier.fillMaxWidth()
                    )

                    Spacer(Modifier.height(4.dp))

                    Button(
                        onClick = {
                            scope.launch {
                                busy = true
                                error = null
                                notice = null
                                try {
                                    val updated = api.updateProfile(
                                        displayName = displayName.trim(),
                                        username = username.trim(),
                                        email = email.trim(),
                                        mobile = mobile.trim().takeIf { it.isNotEmpty() }
                                    )
                                    onUserUpdated(updated)
                                    notice = "Profile details saved."
                                } catch (e: Exception) {
                                    error = e.message ?: "Failed to update profile"
                                } finally {
                                    busy = false
                                }
                            }
                        },
                        enabled = !busy && displayName.isNotBlank() && username.isNotBlank(),
                        colors = ButtonDefaults.buttonColors(containerColor = c.accent),
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(46.dp)
                    ) {
                        Text("Save Profile", color = Color.White, fontWeight = FontWeight.Bold)
                    }
                }
            }

            // Card 2: Appearance
            Surface(
                shape = RoundedCornerShape(16.dp),
                color = c.card,
                shadowElevation = 1.dp,
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp)
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(16.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text("Appearance", fontWeight = FontWeight.Bold, fontSize = 15.sp, color = c.text)
                        Text("Light default or Dark mode", fontSize = 12.sp, color = c.textMuted)
                    }
                    Row(
                        modifier = Modifier
                            .clip(RoundedCornerShape(12.dp))
                            .background(c.surfaceAlt)
                            .padding(4.dp)
                    ) {
                        listOf(false to "Light", true to "Dark").forEach { (dark, label) ->
                            val selected = c.isDark == dark
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(5.dp),
                                modifier = Modifier
                                    .clip(RoundedCornerShape(9.dp))
                                    .background(if (selected) c.accent else Color.Transparent)
                                    .clickable { onToggleTheme(dark) }
                                    .padding(horizontal = 12.dp, vertical = 7.dp)
                            ) {
                                Icon(
                                    if (dark) Icons.Default.DarkMode else Icons.Default.LightMode,
                                    contentDescription = null,
                                    tint = if (selected) Color.White else c.textMuted,
                                    modifier = Modifier.size(15.dp)
                                )
                                Text(
                                    text = label,
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    color = if (selected) Color.White else c.textMuted
                                )
                            }
                        }
                    }
                }
            }

            // Card 3: Security / Password
            Surface(
                shape = RoundedCornerShape(16.dp),
                color = c.card,
                shadowElevation = 1.dp,
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp)
            ) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text("Security", fontWeight = FontWeight.Bold, fontSize = 15.sp, color = c.text)

                    OutlinedTextField(
                        value = currentPw,
                        onValueChange = { currentPw = it },
                        label = { Text("Current Password", maxLines = 1, overflow = TextOverflow.Ellipsis, softWrap = false) },
                        leadingIcon = { Icon(Icons.Default.Lock, contentDescription = null, tint = c.textMuted) },
                        visualTransformation = PasswordVisualTransformation(),
                        singleLine = true,
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier.fillMaxWidth()
                    )

                    OutlinedTextField(
                        value = newPw,
                        onValueChange = { newPw = it },
                        label = { Text("New Password", maxLines = 1, overflow = TextOverflow.Ellipsis, softWrap = false) },
                        leadingIcon = { Icon(Icons.Default.Lock, contentDescription = null, tint = c.accent) },
                        visualTransformation = PasswordVisualTransformation(),
                        singleLine = true,
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier.fillMaxWidth()
                    )

                    Button(
                        onClick = {
                            scope.launch {
                                busy = true
                                error = null
                                notice = null
                                try {
                                    api.changePassword(currentPw, newPw)
                                    currentPw = ""
                                    newPw = ""
                                    notice = "Password updated successfully."
                                } catch (e: Exception) {
                                    error = e.message ?: "Failed to update password"
                                } finally {
                                    busy = false
                                }
                            }
                        },
                        enabled = !busy && currentPw.isNotEmpty() && newPw.length >= 6,
                        colors = ButtonDefaults.buttonColors(containerColor = c.surfaceAlt),
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(44.dp)
                    ) {
                        Text("Update Password", color = c.text, fontWeight = FontWeight.Bold)
                    }
                }
            }

            // Sign Out
            OutlinedButton(
                onClick = onLogout,
                shape = RoundedCornerShape(12.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp)
                    .height(46.dp)
            ) {
                Icon(Icons.AutoMirrored.Filled.Logout, contentDescription = null, tint = c.danger, modifier = Modifier.size(18.dp))
                Spacer(Modifier.width(8.dp))
                Text("Sign Out", color = c.danger, fontWeight = FontWeight.Bold)
            }

            Spacer(Modifier.height(16.dp))
        }
    }
}
