# react-native-config loads the app BuildConfig and reads its public static fields by name.
-keep,allowoptimization class com.multipleride.customer.BuildConfig {
    public static <fields>;
}

# React Native 0.81 registers these inspector bindings by name when InspectorFlags loads JNI.
-keep,allowoptimization,includedescriptorclasses class com.facebook.react.devsupport.CxxInspectorPackagerConnection {
    @com.facebook.proguard.annotations.DoNotStrip <fields>;
    native <methods>;
}
-keep,allowoptimization,includedescriptorclasses class com.facebook.react.devsupport.CxxInspectorPackagerConnection$DelegateImpl {
    @com.facebook.proguard.annotations.DoNotStrip <methods>;
}
