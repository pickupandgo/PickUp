package com.multipleride.driver

import android.app.Activity
import android.content.Intent
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.BaseActivityEventListener
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.uimanager.ViewManager

class DeliveryCameraPackage : ReactPackage {
    override fun createNativeModules(context: ReactApplicationContext): List<NativeModule> =
        listOf(DeliveryCameraModule(context))

    override fun createViewManagers(context: ReactApplicationContext): List<ViewManager<*, *>> =
        emptyList()
}

private class DeliveryCameraModule(context: ReactApplicationContext) :
    ReactContextBaseJavaModule(context) {
    private var pending: Promise? = null

    init {
        context.addActivityEventListener(object : BaseActivityEventListener() {
            override fun onActivityResult(activity: Activity, requestCode: Int, resultCode: Int, data: Intent?) {
                if (requestCode != CAPTURE_REQUEST) return
                val promise = pending ?: return
                pending = null
                val uri = data?.getStringExtra(DeliveryCameraActivity.PHOTO_URI)
                if (resultCode == Activity.RESULT_OK && !uri.isNullOrEmpty()) {
                    promise.resolve(Arguments.createMap().apply {
                        putString("uri", uri)
                        putString("type", "image/jpeg")
                    })
                } else {
                    promise.resolve(null)
                }
            }
        })
    }

    override fun getName(): String = "DeliveryCamera"

    @ReactMethod
    fun capture(title: String, hint: String, shutterLabel: String, closeLabel: String, loading: String, failure: String, promise: Promise) {
        val activity = reactApplicationContext.currentActivity
        if (activity == null) {
            promise.reject("CAMERA_UNAVAILABLE", "The camera cannot open right now.")
            return
        }
        activity.runOnUiThread {
            if (pending != null || activity.isFinishing || activity.isDestroyed) {
                promise.reject("CAMERA_UNAVAILABLE", "The camera cannot open right now.")
                return@runOnUiThread
            }
            pending = promise
            try {
                val intent = Intent(activity, DeliveryCameraActivity::class.java)
                    .putExtra("title", title)
                    .putExtra("hint", hint)
                    .putExtra("shutterLabel", shutterLabel)
                    .putExtra("closeLabel", closeLabel)
                    .putExtra("loading", loading)
                    .putExtra("failure", failure)
                activity.startActivityForResult(intent, CAPTURE_REQUEST)
            } catch (error: Exception) {
                pending = null
                promise.reject("CAMERA_UNAVAILABLE", error)
            }
        }
    }

    private companion object {
        const val CAPTURE_REQUEST = 38141
    }
}
