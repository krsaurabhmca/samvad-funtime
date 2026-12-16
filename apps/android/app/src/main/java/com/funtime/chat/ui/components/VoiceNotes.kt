package com.funtime.chat.ui.components

import android.content.Context
import android.media.MediaPlayer
import android.media.MediaRecorder
import android.media.PlaybackParams
import android.os.Build
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material.icons.filled.Pause
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.funtime.chat.data.FuntimeApi
import com.funtime.chat.model.Attachment
import com.funtime.chat.ui.theme.LocalFuntimeColors
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File

class VoiceNoteRecorder(private val context: Context) {
    private var recorder: MediaRecorder? = null
    private var outputFile: File? = null

    fun start(): File {
        cancel()
        val file = File(context.cacheDir, "voice_${System.currentTimeMillis()}.m4a")
        val mr = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            MediaRecorder(context)
        } else {
            @Suppress("DEPRECATION")
            MediaRecorder()
        }
        mr.setAudioSource(MediaRecorder.AudioSource.MIC)
        mr.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
        mr.setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
        mr.setAudioEncodingBitRate(96_000)
        mr.setAudioSamplingRate(44_100)
        mr.setOutputFile(file.absolutePath)
        mr.prepare()
        mr.start()
        recorder = mr
        outputFile = file
        return file
    }

    fun stopAndReadBytes(): ByteArray? {
        val mr = recorder ?: return null
        val file = outputFile
        recorder = null
        outputFile = null
        return try {
            mr.stop()
            mr.release()
            file?.takeIf { it.exists() }?.readBytes()
        } catch (_: Exception) {
            runCatching { mr.release() }
            null
        } finally {
            runCatching { file?.delete() }
        }
    }

    fun cancel() {
        val mr = recorder
        val file = outputFile
        recorder = null
        outputFile = null
        if (mr != null) {
            runCatching { mr.stop() }
            runCatching { mr.release() }
        }
        runCatching { file?.delete() }
    }
}

fun formatDurationSeconds(totalSec: Int): String {
    val safe = totalSec.coerceAtLeast(0)
    val mins = safe / 60
    val secs = safe % 60
    return "$mins:${secs.toString().padStart(2, '0')}"
}

@Composable
fun VoiceNoteBubble(
    api: FuntimeApi,
    attachment: Attachment,
    isMine: Boolean,
    modifier: Modifier = Modifier
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val c = LocalFuntimeColors.current

    var player by remember(attachment.id) { mutableStateOf<MediaPlayer?>(null) }
    var isLoading by remember(attachment.id) { mutableStateOf(false) }
    var isPlaying by remember(attachment.id) { mutableStateOf(false) }
    var durationMs by remember(attachment.id) { mutableIntStateOf(0) }
    var positionMs by remember(attachment.id) { mutableIntStateOf(0) }
    var playbackRate by remember(attachment.id) { mutableFloatStateOf(1f) }
    var loadError by remember(attachment.id) { mutableStateOf<String?>(null) }

    DisposableEffect(attachment.id) {
        onDispose {
            runCatching { player?.stop() }
            runCatching { player?.release() }
            player = null
        }
    }

    LaunchedEffect(isPlaying, player) {
        while (isPlaying && player != null) {
            val mp = player ?: break
            runCatching {
                positionMs = mp.currentPosition
                if (!mp.isPlaying) {
                    isPlaying = false
                }
            }
            delay(100)
        }
    }

    fun applySpeed(mp: MediaPlayer, speed: Float) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            runCatching {
                mp.playbackParams = PlaybackParams().setSpeed(speed)
            }
        }
    }

    fun togglePlay() {
        val existing = player
        if (existing != null) {
            runCatching {
                if (existing.isPlaying) {
                    existing.pause()
                    isPlaying = false
                } else {
                    applySpeed(existing, playbackRate)
                    existing.start()
                    isPlaying = true
                }
            }
            return
        }
        if (isLoading) return
        isLoading = true
        loadError = null
        scope.launch {
            try {
                val safeExt = attachment.fileName.substringAfterLast('.', "").takeIf { it.isNotBlank() } ?: "m4a"
                val cacheFile = File(context.cacheDir, "vn_${attachment.id}.$safeExt")
                if (!cacheFile.exists() || cacheFile.length() == 0L) {
                    val bytes = api.downloadBytes(api.getDocumentUrl(attachment.id))
                    withContext(Dispatchers.IO) {
                        cacheFile.writeBytes(bytes)
                    }
                }
                val mp = MediaPlayer().apply {
                    setDataSource(cacheFile.absolutePath)
                    prepare()
                }
                durationMs = mp.duration.coerceAtLeast(0)
                positionMs = 0
                mp.setOnCompletionListener {
                    isPlaying = false
                    positionMs = 0
                }
                applySpeed(mp, playbackRate)
                mp.start()
                player = mp
                isPlaying = true
            } catch (e: Exception) {
                loadError = e.message ?: "Unable to play audio"
            } finally {
                isLoading = false
            }
        }
    }

    val accent = c.accent
    val trackBg = if (isMine) Color.Black.copy(alpha = 0.14f) else c.border
    val mutedColor = if (isMine) c.bubbleMineMuted else c.textMuted
    val progress = if (durationMs > 0) (positionMs.toFloat() / durationMs.toFloat()).coerceIn(0f, 1f) else 0f

    Column(modifier = modifier.widthIn(min = 215.dp, max = 270.dp)) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Box(
                modifier = Modifier
                    .size(38.dp)
                    .clip(CircleShape)
                    .background(accent)
                    .clickable { togglePlay() },
                contentAlignment = Alignment.Center
            ) {
                when {
                    isLoading -> CircularProgressIndicator(
                        modifier = Modifier.size(18.dp),
                        color = Color.White,
                        strokeWidth = 2.dp
                    )
                    isPlaying -> Icon(
                        imageVector = Icons.Filled.Pause,
                        contentDescription = "Pause voice note",
                        tint = Color.White,
                        modifier = Modifier.size(20.dp)
                    )
                    else -> Icon(
                        imageVector = Icons.Filled.PlayArrow,
                        contentDescription = "Play voice note",
                        tint = Color.White,
                        modifier = Modifier.size(22.dp)
                    )
                }
            }

            Column(modifier = Modifier.weight(1f)) {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(6.dp)
                        .clip(RoundedCornerShape(999.dp))
                        .background(trackBg)
                ) {
                    Box(
                        modifier = Modifier
                            .fillMaxHeight()
                            .fillMaxWidth(progress)
                            .clip(RoundedCornerShape(999.dp))
                            .background(accent)
                    )
                }
                Spacer(Modifier.height(5.dp))
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(3.dp)
                    ) {
                        Icon(
                            imageVector = Icons.Filled.Mic,
                            contentDescription = null,
                            tint = mutedColor,
                            modifier = Modifier.size(12.dp)
                        )
                        val timeText = when {
                            isPlaying || positionMs > 0 -> formatDurationSeconds(positionMs / 1000)
                            durationMs > 0 -> formatDurationSeconds(durationMs / 1000)
                            else -> "Voice note"
                        }
                        Text(
                            text = timeText,
                            fontSize = 11.sp,
                            color = mutedColor
                        )
                    }

                    val speedLabel = when (playbackRate) {
                        1.5f -> "1.5x"
                        2f -> "2x"
                        else -> "1x"
                    }
                    Text(
                        text = speedLabel,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = c.text,
                        modifier = Modifier
                            .clip(RoundedCornerShape(999.dp))
                            .background(trackBg)
                            .clickable {
                                val next = when (playbackRate) {
                                    1f -> 1.5f
                                    1.5f -> 2f
                                    else -> 1f
                                }
                                playbackRate = next
                                player?.let { applySpeed(it, next) }
                            }
                            .padding(horizontal = 7.dp, vertical = 2.dp)
                    )
                }
            }
        }
        if (loadError != null) {
            Spacer(Modifier.height(4.dp))
            Text(loadError!!, fontSize = 11.sp, color = MaterialTheme.colorScheme.error)
        }
    }
}
