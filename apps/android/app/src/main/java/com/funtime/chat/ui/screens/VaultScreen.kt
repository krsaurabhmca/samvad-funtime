package com.funtime.chat.ui.screens

import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Description
import androidx.compose.material.icons.filled.Download
import androidx.compose.material.icons.filled.FolderOpen
import androidx.compose.material.icons.filled.Image
import androidx.compose.material.icons.filled.PictureAsPdf
import androidx.compose.material.icons.filled.Search
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.funtime.chat.data.FuntimeApi
import com.funtime.chat.model.Attachment
import com.funtime.chat.model.VaultDocument
import com.funtime.chat.model.formatFileSize
import com.funtime.chat.model.formatTime
import com.funtime.chat.model.isImageAttachment
import com.funtime.chat.model.isPdfAttachment
import com.funtime.chat.ui.components.ImageLightboxDialog
import com.funtime.chat.ui.components.NetworkImage
import com.funtime.chat.ui.components.PdfPreviewDialog
import com.funtime.chat.ui.theme.LocalFuntimeColors
import com.funtime.chat.ui.theme.bottomImeAndNavPadding

@Composable
fun VaultScreen(
    convId: Long,
    chatTitle: String,
    api: FuntimeApi,
    onBack: () -> Unit
) {
    val c = LocalFuntimeColors.current
    val context = LocalContext.current

    var allDocs by remember(convId) { mutableStateOf<List<VaultDocument>>(emptyList()) }
    var loading by remember(convId) { mutableStateOf(true) }
    var filterTab by remember(convId) { mutableStateOf("all") } // all, image, pdf, doc
    var query by remember(convId) { mutableStateOf("") }

    var previewImage by remember { mutableStateOf<Attachment?>(null) }
    var previewPdf by remember { mutableStateOf<Attachment?>(null) }

    LaunchedEffect(convId) {
        loading = true
        runCatching { api.listConversationDocuments(convId, null) }
            .onSuccess { allDocs = it }
        loading = false
    }

    val photoCount = remember(allDocs) {
        allDocs.count { isImageAttachment(it.attachment.mimeType, it.attachment.fileName) }
    }
    val pdfCount = remember(allDocs) {
        allDocs.count { isPdfAttachment(it.attachment.mimeType, it.attachment.fileName) }
    }
    val otherCount = (allDocs.size - photoCount - pdfCount).coerceAtLeast(0)
    val totalBytes = remember(allDocs) { allDocs.sumOf { it.attachment.sizeBytes } }

    val filtered = remember(allDocs, filterTab, query) {
        val q = query.trim().lowercase()
        allDocs.filter { item ->
            val att = item.attachment
            val isImg = isImageAttachment(att.mimeType, att.fileName)
            val isPdf = isPdfAttachment(att.mimeType, att.fileName)
            val tabMatch = when (filterTab) {
                "image" -> isImg
                "pdf" -> isPdf
                "doc" -> !isImg && !isPdf
                else -> true
            }
            val queryMatch = q.isEmpty() ||
                att.fileName.lowercase().contains(q) ||
                item.senderName.lowercase().contains(q)
            tabMatch && queryMatch
        }
    }

    fun openAttachment(att: Attachment) {
        when {
            isImageAttachment(att.mimeType, att.fileName) -> previewImage = att
            isPdfAttachment(att.mimeType, att.fileName) -> previewPdf = att
            else -> runCatching {
                context.startActivity(
                    Intent(Intent.ACTION_VIEW, Uri.parse(api.getDocumentUrl(att.id, true)))
                )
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
        // Header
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
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = "Document Vault",
                    color = c.headerText,
                    fontSize = 18.sp,
                    fontWeight = FontWeight.Bold
                )
                Text(
                    text = chatTitle,
                    color = c.headerText.copy(alpha = 0.8f),
                    fontSize = 12.sp,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
            }
        }

        // Vault Summary Stats Card
        Surface(
            shape = RoundedCornerShape(16.dp),
            color = c.card,
            shadowElevation = 1.dp,
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 14.dp, vertical = 12.dp)
        ) {
            Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column {
                        Text("Shared Storage", fontSize = 12.sp, color = c.textMuted, fontWeight = FontWeight.Medium)
                        Text(
                            text = "${allDocs.size} files · ${formatFileSize(totalBytes)}",
                            fontSize = 17.sp,
                            fontWeight = FontWeight.Bold,
                            color = c.text
                        )
                    }
                    Box(
                        modifier = Modifier
                            .size(42.dp)
                            .clip(RoundedCornerShape(12.dp))
                            .background(c.accentSoft),
                        contentAlignment = Alignment.Center
                    ) {
                        Icon(Icons.Default.FolderOpen, contentDescription = null, tint = c.accent)
                    }
                }

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    VaultStatPill(
                        label = "$photoCount Photos",
                        dotColor = Color(0xFF0284C7),
                        modifier = Modifier.weight(1f)
                    )
                    VaultStatPill(
                        label = "$pdfCount PDFs",
                        dotColor = Color(0xFFE11D48),
                        modifier = Modifier.weight(1f)
                    )
                    VaultStatPill(
                        label = "$otherCount Docs",
                        dotColor = c.accent,
                        modifier = Modifier.weight(1f)
                    )
                }
            }
        }

        // Search & Filter Tabs
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 14.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            OutlinedTextField(
                value = query,
                onValueChange = { query = it },
                placeholder = {
                    Text(
                        "Search files...",
                        fontSize = 13.sp,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        softWrap = false
                    )
                },
                leadingIcon = { Icon(Icons.Default.Search, contentDescription = null, tint = c.textMuted) },
                singleLine = true,
                shape = RoundedCornerShape(14.dp),
                modifier = Modifier.fillMaxWidth()
            )

            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                listOf(
                    "all" to "All (${allDocs.size})",
                    "image" to "Photos ($photoCount)",
                    "pdf" to "PDFs ($pdfCount)",
                    "doc" to "Docs ($otherCount)"
                ).forEach { (key, label) ->
                    val selected = filterTab == key
                    Box(
                        modifier = Modifier
                            .clip(RoundedCornerShape(20.dp))
                            .background(if (selected) c.accent else c.surfaceAlt)
                            .clickable { filterTab = key }
                            .padding(horizontal = 12.dp, vertical = 7.dp)
                    ) {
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

        Spacer(Modifier.height(10.dp))

        when {
            loading -> {
                Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    CircularProgressIndicator(color = c.accent)
                }
            }
            filtered.isEmpty() -> {
                Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    Column(horizontalAlignment = Alignment.CenterHorizontally, modifier = Modifier.padding(24.dp)) {
                        Icon(
                            Icons.Default.FolderOpen,
                            contentDescription = null,
                            tint = c.textMuted.copy(alpha = 0.5f),
                            modifier = Modifier.size(48.dp)
                        )
                        Spacer(Modifier.height(8.dp))
                        Text(
                            text = if (allDocs.isEmpty()) "No documents or photos shared yet." else "No files match your filter.",
                            color = c.textMuted,
                            fontSize = 13.sp
                        )
                    }
                }
            }
            filterTab == "image" -> {
                // Clean 3-column Photo Grid
                LazyVerticalGrid(
                    columns = GridCells.Fixed(3),
                    contentPadding = PaddingValues(14.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                    modifier = Modifier.fillMaxSize()
                ) {
                    items(filtered, key = { it.attachment.id }) { item ->
                        val att = item.attachment
                        Box(
                            modifier = Modifier
                                .aspectRatio(1f)
                                .clip(RoundedCornerShape(12.dp))
                                .background(c.surfaceAlt)
                                .clickable { previewImage = att }
                        ) {
                            NetworkImage(
                                url = api.getDocumentUrl(att.id),
                                api = api,
                                contentDescription = att.fileName,
                                modifier = Modifier.fillMaxSize(),
                                contentScale = ContentScale.Crop
                            )
                            Box(
                                modifier = Modifier
                                    .align(Alignment.BottomStart)
                                    .padding(5.dp)
                                    .clip(RoundedCornerShape(6.dp))
                                    .background(Color.Black.copy(alpha = 0.6f))
                                    .padding(horizontal = 5.dp, vertical = 2.dp)
                            ) {
                                Text(formatFileSize(att.sizeBytes), color = Color.White, fontSize = 9.sp, fontWeight = FontWeight.Medium)
                            }
                        }
                    }
                }
            }
            else -> {
                LazyColumn(
                    contentPadding = PaddingValues(horizontal = 14.dp, vertical = 6.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                    modifier = Modifier.fillMaxSize()
                ) {
                    items(filtered, key = { it.attachment.id }) { item ->
                        val att = item.attachment
                        val isImg = isImageAttachment(att.mimeType, att.fileName)
                        val isPdf = isPdfAttachment(att.mimeType, att.fileName)
                        val badgeColor = when {
                            isPdf -> Color(0xFFE11D48)
                            isImg -> Color(0xFF0284C7)
                            else -> c.accent
                        }

                        Surface(
                            shape = RoundedCornerShape(14.dp),
                            color = c.card,
                            shadowElevation = 1.dp,
                            modifier = Modifier
                                .fillMaxWidth()
                                .clickable { openAttachment(att) }
                        ) {
                            Row(
                                modifier = Modifier.padding(12.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(12.dp)
                            ) {
                                if (isImg) {
                                    Box(
                                        modifier = Modifier
                                            .size(48.dp)
                                            .clip(RoundedCornerShape(10.dp))
                                            .background(c.surfaceAlt)
                                    ) {
                                        NetworkImage(
                                            url = api.getDocumentUrl(att.id),
                                            api = api,
                                            contentDescription = att.fileName,
                                            modifier = Modifier.fillMaxSize(),
                                            contentScale = ContentScale.Crop
                                        )
                                    }
                                } else {
                                    Box(
                                        modifier = Modifier
                                            .size(48.dp)
                                            .clip(RoundedCornerShape(10.dp))
                                            .background(badgeColor.copy(alpha = 0.12f)),
                                        contentAlignment = Alignment.Center
                                    ) {
                                        Icon(
                                            imageVector = if (isPdf) Icons.Default.PictureAsPdf else Icons.Default.Description,
                                            contentDescription = null,
                                            tint = badgeColor,
                                            modifier = Modifier.size(24.dp)
                                        )
                                    }
                                }

                                Column(modifier = Modifier.weight(1f)) {
                                    Text(
                                        text = att.fileName,
                                        color = c.text,
                                        fontWeight = FontWeight.SemiBold,
                                        fontSize = 14.sp,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                    Spacer(Modifier.height(2.dp))
                                    Text(
                                        text = "${formatFileSize(att.sizeBytes)} · ${item.senderName} · ${formatTime(att.createdAt)}",
                                        color = c.textMuted,
                                        fontSize = 11.sp,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                    if (isPdf || isImg) {
                                        Text(
                                            text = if (isPdf) "PDF · Tap to read" else "Photo · Tap to view",
                                            color = badgeColor,
                                            fontSize = 10.sp,
                                            fontWeight = FontWeight.SemiBold
                                        )
                                    }
                                }

                                IconButton(onClick = {
                                    runCatching {
                                        context.startActivity(
                                            Intent(Intent.ACTION_VIEW, Uri.parse(api.getDocumentUrl(att.id, true)))
                                        )
                                    }
                                }) {
                                    Icon(Icons.Default.Download, contentDescription = "Download", tint = c.textMuted)
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    previewImage?.let { ImageLightboxDialog(attachment = it, api = api, onClose = { previewImage = null }) }
    previewPdf?.let { PdfPreviewDialog(attachment = it, api = api, onClose = { previewPdf = null }) }
}

@Composable
private fun VaultStatPill(
    label: String,
    dotColor: Color,
    modifier: Modifier = Modifier
) {
    val c = LocalFuntimeColors.current
    Row(
        modifier = modifier
            .clip(RoundedCornerShape(10.dp))
            .background(c.surfaceAlt)
            .padding(horizontal = 8.dp, vertical = 7.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.Center
    ) {
        Box(
            modifier = Modifier
                .size(7.dp)
                .clip(RoundedCornerShape(4.dp))
                .background(dotColor)
        )
        Spacer(Modifier.width(5.dp))
        Text(
            text = label,
            fontSize = 11.sp,
            fontWeight = FontWeight.SemiBold,
            color = c.text,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis
        )
    }
}
