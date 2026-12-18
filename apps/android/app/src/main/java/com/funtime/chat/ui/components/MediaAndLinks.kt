package com.funtime.chat.ui.components

import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Color as AndroidColor
import android.graphics.pdf.PdfRenderer
import android.net.Uri
import android.os.ParcelFileDescriptor
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.detectTransformGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.systemBarsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Download
import androidx.compose.material.icons.automirrored.filled.OpenInNew
import androidx.compose.material.icons.filled.PictureAsPdf
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.Public
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import com.funtime.chat.data.FuntimeApi
import com.funtime.chat.model.Attachment
import com.funtime.chat.model.LinkPreview
import com.funtime.chat.model.extractYouTubeId
import com.funtime.chat.ui.theme.LocalFuntimeColors
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File

@Composable
fun LinkPreviewCardView(
    url: String,
    mine: Boolean,
    api: FuntimeApi,
    onDismiss: (() -> Unit)? = null
) {
    val c = LocalFuntimeColors.current
    val context = LocalContext.current
    val ytId = remember(url) { extractYouTubeId(url) }
    var preview by remember(url) { mutableStateOf<LinkPreview?>(null) }
    var failed by remember(url) { mutableStateOf(false) }

    LaunchedEffect(url) {
        failed = false
        preview = null
        try {
            preview = api.getLinkPreview(url)
        } catch (_: Exception) {
            failed = true
        }
    }

    if (ytId == null && (failed || preview == null)) return

    val cardBg = if (mine) {
        if (c.isDark) Color.Black.copy(alpha = 0.22f) else Color.Black.copy(alpha = 0.05f)
    } else {
        c.surfaceAlt
    }
    val borderCol = if (mine) {
        if (c.isDark) Color.White.copy(alpha = 0.14f) else Color.Black.copy(alpha = 0.08f)
    } else {
        c.border
    }
    val titleCol = if (mine) c.bubbleMineText else c.text
    val subCol = if (mine) c.bubbleMineMuted else c.textMuted

    Box(
        modifier = Modifier
            .padding(top = 6.dp)
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .background(cardBg)
            .border(1.dp, borderCol, RoundedCornerShape(12.dp))
            .clickable {
                runCatching {
                    context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
                }
            }
    ) {
        Column {
            if (ytId != null) {
                val thumbUrl = preview?.imageUrl ?: "https://i.ytimg.com/vi/$ytId/hqdefault.jpg"
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .aspectRatio(16f / 9f)
                        .background(Color.Black),
                    contentAlignment = Alignment.Center
                ) {
                    NetworkImage(
                        url = thumbUrl,
                        api = api,
                        contentDescription = preview?.title ?: "YouTube Video",
                        modifier = Modifier.fillMaxSize(),
                        contentScale = ContentScale.Crop
                    )
                    Box(
                        modifier = Modifier
                            .fillMaxSize()
                            .background(Color.Black.copy(alpha = 0.22f))
                    )
                    Box(
                        modifier = Modifier
                            .size(width = 56.dp, height = 38.dp)
                            .clip(RoundedCornerShape(10.dp))
                            .background(Color(0xFFDC2626)),
                        contentAlignment = Alignment.Center
                    ) {
                        Icon(
                            imageVector = Icons.Default.PlayArrow,
                            contentDescription = "Play on YouTube",
                            tint = Color.White,
                            modifier = Modifier.size(28.dp)
                        )
                    }
                }
                Column(modifier = Modifier.padding(10.dp)) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        Box(
                            modifier = Modifier
                                .size(8.dp)
                                .clip(RoundedCornerShape(4.dp))
                                .background(Color(0xFFDC2626))
                        )
                        Text("YouTube", fontSize = 11.sp, fontWeight = FontWeight.SemiBold, color = subCol)
                        Spacer(Modifier.weight(1f))
                        Icon(Icons.AutoMirrored.Filled.OpenInNew, contentDescription = null, tint = subCol, modifier = Modifier.size(13.dp))
                    }
                    Spacer(Modifier.height(3.dp))
                    Text(
                        text = preview?.title ?: "YouTube Video",
                        fontSize = 13.sp,
                        fontWeight = FontWeight.Bold,
                        color = titleCol,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis
                    )
                    Text(
                        text = preview?.description ?: "Tap to watch on YouTube",
                        fontSize = 11.sp,
                        color = subCol,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
            } else if (preview != null) {
                val p = preview!!
                if (!p.imageUrl.isNullOrBlank()) {
                    NetworkImage(
                        url = p.imageUrl,
                        api = api,
                        contentDescription = p.title,
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(130.dp),
                        contentScale = ContentScale.Crop
                    )
                }
                Column(modifier = Modifier.padding(10.dp)) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(5.dp)
                    ) {
                        Icon(Icons.Default.Public, contentDescription = null, tint = subCol, modifier = Modifier.size(12.dp))
                        Text(
                            text = p.siteName ?: p.domain,
                            fontSize = 11.sp,
                            fontWeight = FontWeight.Medium,
                            color = subCol,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.weight(1f)
                        )
                        Icon(Icons.AutoMirrored.Filled.OpenInNew, contentDescription = null, tint = subCol, modifier = Modifier.size(12.dp))
                    }
                    Spacer(Modifier.height(2.dp))
                    Text(
                        text = p.title,
                        fontSize = 13.sp,
                        fontWeight = FontWeight.Bold,
                        color = titleCol,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis
                    )
                    if (p.description.isNotBlank()) {
                        Text(
                            text = p.description,
                            fontSize = 11.sp,
                            color = subCol,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                }
            }
        }

        if (onDismiss != null) {
            Box(
                modifier = Modifier
                    .align(Alignment.TopEnd)
                    .padding(6.dp)
                    .size(24.dp)
                    .clip(RoundedCornerShape(12.dp))
                    .background(Color.Black.copy(alpha = 0.6f))
                    .clickable { onDismiss() },
                contentAlignment = Alignment.Center
            ) {
                Icon(Icons.Default.Close, contentDescription = "Dismiss", tint = Color.White, modifier = Modifier.size(14.dp))
            }
        }
    }
}

@Composable
fun ImageLightboxDialog(
    attachment: Attachment,
    api: FuntimeApi,
    onClose: () -> Unit
) {
    val context = LocalContext.current
    var scale by remember(attachment.id) { mutableFloatStateOf(1f) }
    var offset by remember(attachment.id) { mutableStateOf(Offset.Zero) }

    Dialog(
        onDismissRequest = onClose,
        properties = DialogProperties(usePlatformDefaultWidth = false)
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .background(Color.Black.copy(alpha = 0.96f))
                .systemBarsPadding()
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 12.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = attachment.fileName,
                    color = Color.White,
                    fontSize = 14.sp,
                    fontWeight = FontWeight.SemiBold,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f)
                )
                IconButton(onClick = {
                    runCatching {
                        context.startActivity(
                            Intent(Intent.ACTION_VIEW, Uri.parse(api.getDocumentUrl(attachment.id, true)))
                        )
                    }
                }) {
                    Icon(Icons.Default.Download, contentDescription = "Download", tint = Color.White)
                }
                IconButton(onClick = onClose) {
                    Icon(Icons.Default.Close, contentDescription = "Close", tint = Color.White)
                }
            }

            Box(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth()
                    .pointerInput(attachment.id) {
                        detectTapGestures(
                            onDoubleTap = {
                                if (scale > 1.2f) {
                                    scale = 1f
                                    offset = Offset.Zero
                                } else {
                                    scale = 2.5f
                                }
                            }
                        )
                    }
                    .pointerInput(attachment.id) {
                        detectTransformGestures { _, pan, zoom, _ ->
                            val newScale = (scale * zoom).coerceIn(1f, 5f)
                            scale = newScale
                            if (newScale <= 1.01f) {
                                offset = Offset.Zero
                            } else {
                                val maxX = (size.width * (newScale - 1f)) / 2f
                                val maxY = (size.height * (newScale - 1f)) / 2f
                                offset = Offset(
                                    x = (offset.x + pan.x * newScale).coerceIn(-maxX, maxX),
                                    y = (offset.y + pan.y * newScale).coerceIn(-maxY, maxY)
                                )
                            }
                        }
                    }
                    .padding(12.dp),
                contentAlignment = Alignment.Center
            ) {
                NetworkImage(
                    url = api.getDocumentUrl(attachment.id),
                    api = api,
                    contentDescription = attachment.fileName,
                    modifier = Modifier
                        .fillMaxSize()
                        .graphicsLayer {
                            scaleX = scale
                            scaleY = scale
                            translationX = offset.x
                            translationY = offset.y
                        },
                    contentScale = ContentScale.Fit,
                    placeholder = { CircularProgressIndicator(color = Color.White) }
                )
            }

            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(bottom = 14.dp),
                contentAlignment = Alignment.Center
            ) {
                Box(
                    modifier = Modifier
                        .clip(RoundedCornerShape(16.dp))
                        .background(Color.White.copy(alpha = 0.14f))
                        .padding(horizontal = 12.dp, vertical = 5.dp)
                ) {
                    Text(
                        text = if (scale > 1.05f) {
                            "${"%.1f".format(scale)}x · Double-tap to reset"
                        } else {
                            "Pinch or double-tap to zoom"
                        },
                        color = Color.White.copy(alpha = 0.85f),
                        fontSize = 11.sp
                    )
                }
            }
        }
    }
}

@Composable
fun PdfPreviewDialog(
    attachment: Attachment,
    api: FuntimeApi,
    onClose: () -> Unit
) {
    val context = LocalContext.current
    var pages by remember(attachment.id) { mutableStateOf<List<Bitmap>>(emptyList()) }
    var loading by remember(attachment.id) { mutableStateOf(true) }
    var errorMsg by remember(attachment.id) { mutableStateOf<String?>(null) }

    LaunchedEffect(attachment.id) {
        loading = true
        errorMsg = null
        pages = emptyList()
        try {
            val bytes = api.downloadBytes(api.getDocumentUrl(attachment.id, false))
            val rendered = withContext(Dispatchers.IO) {
                val tempFile = File(context.cacheDir, "preview_${attachment.id}.pdf")
                tempFile.writeBytes(bytes)
                val pfd = ParcelFileDescriptor.open(tempFile, ParcelFileDescriptor.MODE_READ_ONLY)
                val renderer = PdfRenderer(pfd)
                val list = mutableListOf<Bitmap>()
                try {
                    val count = minOf(renderer.pageCount, 30)
                    for (i in 0 until count) {
                        renderer.openPage(i).use { page ->
                            val targetW = 1200
                            val targetH = ((page.height.toFloat() / page.width.toFloat().coerceAtLeast(1f)) * targetW).toInt()
                                .coerceAtLeast(100)
                            val bmp = Bitmap.createBitmap(targetW, targetH, Bitmap.Config.ARGB_8888)
                            bmp.eraseColor(AndroidColor.WHITE)
                            page.render(bmp, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
                            list.add(bmp)
                        }
                    }
                } finally {
                    renderer.close()
                    pfd.close()
                }
                list
            }
            pages = rendered
        } catch (e: Exception) {
            errorMsg = e.message ?: "Failed to render PDF"
        } finally {
            loading = false
        }
    }

    Dialog(
        onDismissRequest = onClose,
        properties = DialogProperties(usePlatformDefaultWidth = false)
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .background(Color(0xFF111827))
                .systemBarsPadding()
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(Color(0xFF1F2937))
                    .padding(horizontal = 12.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Icon(Icons.Default.PictureAsPdf, contentDescription = null, tint = Color(0xFFF87171))
                Spacer(Modifier.size(8.dp))
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = attachment.fileName,
                        color = Color.White,
                        fontSize = 14.sp,
                        fontWeight = FontWeight.SemiBold,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                    if (pages.isNotEmpty()) {
                        Text("${pages.size} page(s)", color = Color.White.copy(alpha = 0.7f), fontSize = 11.sp)
                    }
                }
                IconButton(onClick = {
                    runCatching {
                        context.startActivity(
                            Intent(Intent.ACTION_VIEW, Uri.parse(api.getDocumentUrl(attachment.id, true)))
                        )
                    }
                }) {
                    Icon(Icons.Default.Download, contentDescription = "Download", tint = Color.White)
                }
                IconButton(onClick = onClose) {
                    Icon(Icons.Default.Close, contentDescription = "Close", tint = Color.White)
                }
            }

            Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                when {
                    loading -> {
                        Column(horizontalAlignment = Alignment.CenterHorizontally) {
                            CircularProgressIndicator(color = Color(0xFF00A884))
                            Spacer(Modifier.height(10.dp))
                            Text("Loading PDF preview...", color = Color.White.copy(alpha = 0.8f), fontSize = 13.sp)
                        }
                    }
                    errorMsg != null -> {
                        Surface(shape = RoundedCornerShape(12.dp), color = Color(0xFF1F2937), modifier = Modifier.padding(24.dp)) {
                            Column(modifier = Modifier.padding(20.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                                Text(errorMsg ?: "Preview failed", color = Color.White, fontSize = 13.sp)
                                Spacer(Modifier.height(10.dp))
                                Text(
                                    text = "Tap to Open Externally",
                                    color = Color(0xFF53BDEB),
                                    fontWeight = FontWeight.Bold,
                                    modifier = Modifier.clickable {
                                        runCatching {
                                            context.startActivity(
                                                Intent(Intent.ACTION_VIEW, Uri.parse(api.getDocumentUrl(attachment.id, false)))
                                            )
                                        }
                                    }
                                )
                            }
                        }
                    }
                    else -> {
                        LazyColumn(
                            modifier = Modifier.fillMaxSize(),
                            verticalArrangement = Arrangement.spacedBy(10.dp),
                            contentPadding = androidx.compose.foundation.layout.PaddingValues(12.dp)
                        ) {
                            itemsIndexed(pages) { index, bmp ->
                                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                                    Image(
                                        bitmap = bmp.asImageBitmap(),
                                        contentDescription = "Page ${index + 1}",
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .clip(RoundedCornerShape(6.dp))
                                            .background(Color.White),
                                        contentScale = ContentScale.FillWidth
                                    )
                                    Text(
                                        text = "Page ${index + 1} of ${pages.size}",
                                        color = Color.White.copy(alpha = 0.6f),
                                        fontSize = 11.sp,
                                        modifier = Modifier.padding(top = 4.dp)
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
