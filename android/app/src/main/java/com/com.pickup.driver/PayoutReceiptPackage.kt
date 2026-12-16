package com.multipleride.driver

import android.content.ContentValues
import android.os.Build
import android.provider.MediaStore
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.*
import com.facebook.react.uimanager.ViewManager

class PayoutReceiptPackage : ReactPackage {
  override fun createNativeModules(context: ReactApplicationContext): List<NativeModule> =
    listOf(PayoutReceiptModule(context))
  override fun createViewManagers(context: ReactApplicationContext): List<ViewManager<*, *>> = emptyList()
}

class PayoutReceiptModule(context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
  override fun getName() = "PayoutReceipt"

  @ReactMethod
  fun save(body: String, promise: Promise) {
    if (Build.VERSION.SDK_INT < 29 || body.length !in 1..8192) {
      promise.reject("UNSUPPORTED", "Cannot save receipt")
      return
    }
    val resolver = reactApplicationContext.contentResolver
    try {
      val values = ContentValues().apply {
        put(MediaStore.MediaColumns.DISPLAY_NAME, "MultipleRide-receipt-${System.currentTimeMillis()}.txt")
        put(MediaStore.MediaColumns.MIME_TYPE, "text/plain")
        put(MediaStore.MediaColumns.IS_PENDING, 1)
      }
      val uri = checkNotNull(resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values))
      try {
        checkNotNull(resolver.openOutputStream(uri)).use { it.write(body.toByteArray(Charsets.UTF_8)) }
        values.clear()
        values.put(MediaStore.MediaColumns.IS_PENDING, 0)
        check(resolver.update(uri, values, null, null) == 1)
      } catch (e: Exception) {
        resolver.delete(uri, null, null)
        throw e
      }
      promise.resolve(true)
    } catch (e: Exception) {
      promise.reject("SAVE_FAILED", "Cannot save receipt")
    }
  }
}
