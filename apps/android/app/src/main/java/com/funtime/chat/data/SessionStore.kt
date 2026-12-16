package com.funtime.chat.data

import android.content.Context

class SessionStore(context: Context) {
    private val prefs = context.getSharedPreferences("funtime_session", Context.MODE_PRIVATE)

    var token: String?
        get() = prefs.getString("jwt_token", null)
        set(value) {
            prefs.edit().apply {
                if (value == null) remove("jwt_token") else putString("jwt_token", value)
            }.apply()
        }

    var serverUrl: String
        get() = prefs.getString("server_url", DEFAULT_SERVER_URL)
            ?.trim()
            ?.trimEnd('/')
            ?.ifEmpty { DEFAULT_SERVER_URL }
            ?: DEFAULT_SERVER_URL
        set(value) {
            val clean = value.trim().trimEnd('/').ifEmpty { DEFAULT_SERVER_URL }
            prefs.edit().putString("server_url", clean).apply()
        }

    var isDark: Boolean
        get() = prefs.getBoolean("theme_dark", false) // Default Light
        set(value) {
            prefs.edit().putBoolean("theme_dark", value).apply()
        }

    var userId: Long
        get() = prefs.getLong("user_id", 0L)
        set(value) {
            prefs.edit().putLong("user_id", value).apply()
        }

    companion object {
        const val DEFAULT_SERVER_URL = "https://api.offerplant.com"
    }
}
