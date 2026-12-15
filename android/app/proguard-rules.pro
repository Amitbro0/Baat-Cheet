# Add project specific ProGuard rules here.
# You can control the set of applied configuration files using the
# proguardFiles setting in build.gradle.

# Keep MainActivity & its @JavascriptInterface bridge methods intact under R8
-keep class com.amitbro0.baatcheet.** { *; }
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}

# Preserve WebView & Capacitor annotations cleanly
-keepattributes *Annotation*,JavascriptInterface
