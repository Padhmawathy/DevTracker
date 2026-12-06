package com.padhmawathy.devtrack

import android.webkit.WebView

class MainActivity : TauriActivity() {
    override fun onWebViewCreate(webView: WebView) {
        super.onWebViewCreate(webView)
        webView.addJavascriptInterface(DevTrackNative(this), "DevTrackNative")
    }
}
