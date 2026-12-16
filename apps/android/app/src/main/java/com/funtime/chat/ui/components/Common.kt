package com.funtime.chat.ui.components

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.provider.OpenableColumns
import android.util.LruCache
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.DoneAll
import androidx.compose.material.icons.filled.Group
import androidx.compose.material.icons.filled.Schedule
import androidx.core.content.FileProvider
import java.io.ByteArrayOutputStream
import java.io.File
import androidx.compose.material3.Icon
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
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.funtime.chat.data.FuntimeApi
import com.funtime.chat.model.ReceiptStatus
import com.funtime.chat.model.getInitials
import com.funtime.chat.ui.theme.LocalFuntimeColors
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

object BitmapMemoryCache {
    private val cache = object : LruCache<String, Bitmap>(24 * 1024 * 1024) {
        override fun sizeOf(key: String, value: Bitmap): Int = value.byteCount
    }

    fun get(url: String): Bitmap? = cache.get(url)
    fun put(url: String, bmp: Bitmap) {
        if (bmp.byteCount <= 8 * 1024 * 1024) {
            cache.put(url, bmp)
        }
    }
}

@Composable
fun NetworkImage(
    url: String?,
    api: FuntimeApi,
    contentDescription: String?,
    modifier: Modifier = Modifier,
    contentScale: ContentScale = ContentScale.Crop,
    placeholder: @Composable () -> Unit = {}
) {
    var bitmap by remember(url) { mutableStateOf(url?.let { BitmapMemoryCache.get(it) }) }

    LaunchedEffect(url) {
        if (url.isNullOrBlank()) {
            bitmap = null
            return@LaunchedEffect
        }
        BitmapMemoryCache.get(url)?.let {
            bitmap = it
            return@LaunchedEffect
        }
        try {
            val bytes = api.downloadBytes(url)
            val decoded = withContext(Dispatchers.Default) {
                val opts = BitmapFactory.Options().apply { inJustDecodeBounds = true }
                BitmapFactory.decodeByteArray(bytes, 0, bytes.size, opts)
                var sample = 1
                while (opts.outWidth / sample > 1600 || opts.outHeight / sample > 1600) {
                    sample *= 2
                }
                BitmapFactory.decodeByteArray(
                    bytes,
                    0,
                    bytes.size,
                    BitmapFactory.Options().apply { inSampleSize = sample }
                )
            }
            if (decoded != null) {
                BitmapMemoryCache.put(url, decoded)
                bitmap = decoded
            }
        } catch (_: Exception) {
        }
    }

    val bmp = bitmap
    if (bmp != null) {
        Image(
            bitmap = bmp.asImageBitmap(),
            contentDescription = contentDescription,
            modifier = modifier,
            contentScale = contentScale
        )
    } else {
        Box(modifier = modifier, contentAlignment = Alignment.Center) {
            placeholder()
        }
    }
}

@Composable
fun AvatarView(
    label: String,
    avatarPath: String?,
    api: FuntimeApi,
    size: Dp = 44.dp,
    isGroup: Boolean = false,
    online: Boolean = false
) {
    val c = LocalFuntimeColors.current
    val resolved = if (!isGroup) api.resolveAssetUrl(avatarPath) else null

    Box(modifier = Modifier.size(size)) {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .clip(CircleShape)
                .background(if (isGroup) c.accent.copy(alpha = 0.16f) else c.surfaceAlt),
            contentAlignment = Alignment.Center
        ) {
            if (isGroup) {
                Icon(
                    imageVector = Icons.Default.Group,
                    contentDescription = label,
                    tint = c.accent,
                    modifier = Modifier.size(size * 0.52f)
                )
            } else if (resolved != null) {
                NetworkImage(
                    url = resolved,
                    api = api,
                    contentDescription = label,
                    modifier = Modifier.fillMaxSize(),
                    placeholder = {
                        Text(
                            text = getInitials(label),
                            color = c.text,
                            fontWeight = FontWeight.Bold,
                            fontSize = (size.value * 0.34f).sp
                        )
                    }
                )
            } else {
                Text(
                    text = getInitials(label),
                    color = c.text,
                    fontWeight = FontWeight.Bold,
                    fontSize = (size.value * 0.34f).sp
                )
            }
        }

        if (online) {
            Box(
                modifier = Modifier
                    .size(12.dp)
                    .align(Alignment.BottomEnd)
                    .clip(CircleShape)
                    .background(Color(0xFF25D366))
                    .border(2.dp, c.surface, CircleShape)
            )
        }
    }
}

@Composable
fun ReceiptTickIcon(
    status: ReceiptStatus,
    mutedColor: Color,
    size: Dp = 14.dp,
    isPending: Boolean = false
) {
    val c = LocalFuntimeColors.current
    if (isPending) {
        Icon(
            imageVector = Icons.Default.Schedule,
            contentDescription = "Sending",
            tint = mutedColor,
            modifier = Modifier.size((size.value - 1f).dp)
        )
        return
    }
    Icon(
        imageVector = if (status == ReceiptStatus.SENT) Icons.Default.Check else Icons.Default.DoneAll,
        contentDescription = status.name,
        tint = if (status == ReceiptStatus.READ) c.tickBlue else mutedColor,
        modifier = Modifier.size(size)
    )
}

data class PickedFile(val name: String, val mimeType: String, val bytes: ByteArray)

fun createCameraCaptureFile(context: Context): Pair<Uri, File> {
    val file = File(context.cacheDir, "cam_${System.currentTimeMillis()}.jpg")
    val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
    return uri to file
}

suspend fun compressCameraImage(file: File): PickedFile? = withContext(Dispatchers.Default) {
    if (!file.exists()) return@withContext null
    val rawBytes = file.readBytes()
    file.delete()
    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeByteArray(rawBytes, 0, rawBytes.size, bounds)
    var sample = 1
    while (bounds.outWidth / sample > 1920 || bounds.outHeight / sample > 1920) {
        sample *= 2
    }
    val bmp = BitmapFactory.decodeByteArray(
        rawBytes,
        0,
        rawBytes.size,
        BitmapFactory.Options().apply { inSampleSize = sample }
    ) ?: return@withContext PickedFile(file.name, "image/jpeg", rawBytes)

    val out = ByteArrayOutputStream()
    bmp.compress(Bitmap.CompressFormat.JPEG, 85, out)
    bmp.recycle()
    PickedFile(name = file.name, mimeType = "image/jpeg", bytes = out.toByteArray())
}

suspend fun readPickedFile(context: Context, uri: Uri): PickedFile? = withContext(Dispatchers.IO) {
    val cr = context.contentResolver
    var name = "document"
    cr.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { cursor ->
        if (cursor.moveToFirst()) {
            val idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
            if (idx >= 0) name = cursor.getString(idx) ?: name
        }
    }
    val mime = cr.getType(uri) ?: "application/octet-stream"
    val bytes = cr.openInputStream(uri)?.use { it.readBytes() } ?: return@withContext null
    PickedFile(name = name, mimeType = mime, bytes = bytes)
}
