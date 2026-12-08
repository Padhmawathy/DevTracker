package com.padhmawathy.devtrack

import android.webkit.WebView

class MainActivity : TauriActivity() {
    override fun onWebViewCreate(webView: WebView) {
        super.onWebViewCreate(webView)
        webView.addJavascriptInterface(DevTrackNative(this), "DevTrackNative")
    }

    override fun onResume() {
        super.onResume()
        // Opening the app counts as having seen the reminder; snoozes are kept.
        DevTrackAlarms.stopRepeats(applicationContext)
    }
}
