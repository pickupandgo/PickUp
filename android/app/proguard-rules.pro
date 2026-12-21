# react-native-config reads these fields by name at runtime.
-keep class com.multipleride.driver.BuildConfig { public static <fields>; }

# Firebase, Play services and React Native provide their own consumer rules.
# Checkout uses reflection and payment callbacks from the host app.
-keepattributes *Annotation*
-keep class com.razorpay.** { *; }
-keepclasseswithmembers class * {
    public void onPayment*(...);
}

# RNScreensFragmentFactory checks the package prefix before restoring saved state.
# Renaming these classes makes Android instantiate an invalid saved screen.
-keepnames class com.swmansion.rnscreens.** extends androidx.fragment.app.Fragment
