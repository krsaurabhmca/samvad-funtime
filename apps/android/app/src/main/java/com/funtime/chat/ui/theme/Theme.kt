package com.funtime.chat.ui.theme

import android.app.Activity
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.union
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.layout.windowInsetsTopHeight
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.platform.LocalView
import androidx.core.view.WindowCompat

data class FuntimeColors(
    val isDark: Boolean,
    val wallpaper: Color,
    val surface: Color,
    val card: Color,
    val headerBg: Color,
    val headerAccent: Color,
    val headerText: Color,
    val surfaceAlt: Color,
    val border: Color,
    val text: Color,
    val textMuted: Color,
    val inputBg: Color,
    val bubbleMine: Color,
    val bubbleMineText: Color,
    val bubbleMineMuted: Color,
    val bubbleOther: Color,
    val bubbleOtherText: Color,
    val accent: Color,
    val accentSoft: Color,
    val unreadBadge: Color,
    val tickBlue: Color,
    val danger: Color
)

val LightFuntimeColors = FuntimeColors(
    isDark = false,
    wallpaper = Color(0xFFECE5DD),
    surface = Color(0xFFF5F7F9),
    card = Color(0xFFFFFFFF),
    headerBg = Color(0xFF008069),
    headerAccent = Color(0xFF00A884),
    headerText = Color(0xFFFFFFFF),
    surfaceAlt = Color(0xFFEEF1F4),
    border = Color(0xFFE3E8EE),
    text = Color(0xFF111B21),
    textMuted = Color(0xFF667781),
    inputBg = Color(0xFFFFFFFF),
    bubbleMine = Color(0xFFD9FDD3),
    bubbleMineText = Color(0xFF111B21),
    bubbleMineMuted = Color(0xFF5E6F78),
    bubbleOther = Color(0xFFFFFFFF),
    bubbleOtherText = Color(0xFF111B21),
    accent = Color(0xFF008069),
    accentSoft = Color(0xFFE6F7F1),
    unreadBadge = Color(0xFF25D366),
    tickBlue = Color(0xFF53BDEB),
    danger = Color(0xFFE11D48)
)

val DarkFuntimeColors = FuntimeColors(
    isDark = true,
    wallpaper = Color(0xFF0B141A),
    surface = Color(0xFF111B21),
    card = Color(0xFF18242B),
    headerBg = Color(0xFF1F2C34),
    headerAccent = Color(0xFF00A884),
    headerText = Color(0xFFE9EDEF),
    surfaceAlt = Color(0xFF202C33),
    border = Color(0xFF2A3942),
    text = Color(0xFFE9EDEF),
    textMuted = Color(0xFF8696A0),
    inputBg = Color(0xFF202C33),
    bubbleMine = Color(0xFF005C4B),
    bubbleMineText = Color(0xFFE9EDEF),
    bubbleMineMuted = Color(0xFFAEBAC1),
    bubbleOther = Color(0xFF202C33),
    bubbleOtherText = Color(0xFFE9EDEF),
    accent = Color(0xFF00A884),
    accentSoft = Color(0xFF0A332C),
    unreadBadge = Color(0xFF00A884),
    tickBlue = Color(0xFF53BDEB),
    danger = Color(0xFFFB7185)
)

val LocalFuntimeColors = staticCompositionLocalOf { LightFuntimeColors }

/** Bottom inset helper that combines navigation bar and IME cleanly without double padding. */
@Composable
fun Modifier.bottomImeAndNavPadding(): Modifier =
    this.windowInsetsPadding(WindowInsets.ime.union(WindowInsets.navigationBars))

@Suppress("DEPRECATION")
@Composable
fun FuntimeTheme(
    isDark: Boolean,
    statusBarOverride: Color? = null,
    content: @Composable () -> Unit
) {
    val palette = if (isDark) DarkFuntimeColors else LightFuntimeColors
    val topBarColor = statusBarOverride ?: palette.headerBg
    val lightIconsOnStatusBar = topBarColor.luminance() > 0.55f
    val view = LocalView.current
    if (!view.isInEditMode) {
        SideEffect {
            val window = (view.context as? Activity)?.window ?: return@SideEffect
            window.statusBarColor = topBarColor.toArgb()
            window.navigationBarColor = palette.surface.toArgb()
            val controller = WindowCompat.getInsetsController(window, view)
            controller.isAppearanceLightStatusBars = lightIconsOnStatusBar
            controller.isAppearanceLightNavigationBars = !isDark
        }
    }

    val m3 = if (isDark) {
        darkColorScheme(
            primary = palette.accent,
            background = palette.surface,
            surface = palette.card,
            onPrimary = Color.White,
            onBackground = palette.text,
            onSurface = palette.text
        )
    } else {
        lightColorScheme(
            primary = palette.accent,
            background = palette.surface,
            surface = palette.card,
            onPrimary = Color.White,
            onBackground = palette.text,
            onSurface = palette.text
        )
    }

    CompositionLocalProvider(LocalFuntimeColors provides palette) {
        MaterialTheme(colorScheme = m3) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(palette.surface)
            ) {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .windowInsetsTopHeight(WindowInsets.statusBars)
                        .background(topBarColor)
                )
                content()
            }
        }
    }
}
