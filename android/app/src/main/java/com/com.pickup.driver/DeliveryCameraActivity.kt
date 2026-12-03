package com.multipleride.driver

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Bundle
import android.util.Size
import android.view.Gravity
import android.view.View
import android.widget.FrameLayout
import android.widget.ImageButton
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import androidx.activity.ComponentActivity
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageCapture
import androidx.camera.core.ImageCaptureException
import androidx.camera.core.Preview
import androidx.camera.core.UseCaseGroup
import androidx.camera.core.resolutionselector.ResolutionSelector
import androidx.camera.core.resolutionselector.ResolutionStrategy
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.core.content.ContextCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.doOnLayout
import java.io.File

/** The driver explicitly opens this private activity after verifying the current stop. */
class DeliveryCameraActivity : ComponentActivity() {
    private lateinit var viewFinder: PreviewView
    private lateinit var shutter: ImageButton
    private lateinit var notice: TextView
    private var imageCapture: ImageCapture? = null
    private var pendingPhoto: File? = null
    private var streaming = false
    private var cameraFailed = false

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        WindowCompat.setDecorFitsSystemWindows(window, false)
        WindowCompat.getInsetsController(window, window.decorView).apply {
            isAppearanceLightStatusBars = false
            isAppearanceLightNavigationBars = false
        }
        setContentView(createCameraLayout())
        viewFinder.doOnLayout { startPreview() }
    }

    private fun createCameraLayout(): FrameLayout {
        val root = FrameLayout(this).apply { setBackgroundColor(Color.BLACK) }
        viewFinder = PreviewView(this).apply {
            implementationMode = PreviewView.ImplementationMode.COMPATIBLE
            scaleType = PreviewView.ScaleType.FILL_CENTER
            importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
        }
        root.addView(viewFinder, FrameLayout.LayoutParams(-1, -1))
        root.addView(FramingGuide(this), FrameLayout.LayoutParams(-1, -1))

        val header = FrameLayout(this).apply { setBackgroundColor(0xB0131B2C.toInt()) }
        val title = label(text("title"), 16f)
        ViewCompat.setAccessibilityHeading(title, true)
        header.addView(title, FrameLayout.LayoutParams(-1, dp(56)).apply {
            topMargin = 0
            marginStart = dp(54)
            marginEnd = dp(54)
        })
        val close = label("×", 30f).apply {
            contentDescription = text("closeLabel")
            setOnClickListener { finish() }
        }
        header.addView(close, FrameLayout.LayoutParams(dp(52), dp(56), Gravity.START))
        root.addView(header, FrameLayout.LayoutParams(-1, -2, Gravity.TOP))

        val bottom = FrameLayout(this).apply { setBackgroundColor(0xCF131B2C.toInt()) }
        val hint = label(text("hint"), 13f)
        shutter = ImageButton(this).apply {
            contentDescription = text("shutterLabel")
            background = circle(0x20FFFFFF, outlined = true)
            setImageDrawable(circle(Color.WHITE).apply { setSize(dp(46), dp(46)) })
            scaleType = ImageView.ScaleType.CENTER
            setOnClickListener { takePhoto() }
        }
        // Position the shutter below the hint even when Android uses a larger font.
        val actions = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
            setPadding(dp(16), dp(12), dp(16), dp(14))
        }
        actions.addView(hint, LinearLayout.LayoutParams(-1, -2))
        actions.addView(shutter, LinearLayout.LayoutParams(dp(62), dp(62)).apply {
            topMargin = dp(10)
        })
        bottom.addView(actions, FrameLayout.LayoutParams(-1, -2))
        root.addView(bottom, FrameLayout.LayoutParams(-1, -2, Gravity.BOTTOM))

        notice = label(text("loading"), 14f).apply {
            accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE
            setBackgroundColor(0xCC131B2C.toInt())
            setPadding(dp(16), dp(10), dp(16), dp(10))
        }
        root.addView(notice, FrameLayout.LayoutParams(-2, -2, Gravity.CENTER).apply {
            marginStart = dp(20)
            marginEnd = dp(20)
        })
        ViewCompat.setOnApplyWindowInsetsListener(root) { _, insets ->
            val safe = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            header.setPadding(safe.left, safe.top, safe.right, 0)
            bottom.setPadding(safe.left, 0, safe.right, safe.bottom)
            insets
        }
        updateShutter()
        return root
    }

    private fun startPreview() {
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
            showCameraFailure()
            return
        }
        val executor = ContextCompat.getMainExecutor(this)
        val provider = ProcessCameraProvider.getInstance(this)
        provider.addListener({
            if (isDestroyed || isFinishing) return@addListener
            try {
                val preview = Preview.Builder().build().also {
                    it.setSurfaceProvider(viewFinder.surfaceProvider)
                }
                val camera = ImageCapture.Builder()
                    .setJpegQuality(85)
                    .setResolutionSelector(
                        ResolutionSelector.Builder().setResolutionStrategy(
                            ResolutionStrategy(Size(1600, 1200), ResolutionStrategy.FALLBACK_RULE_CLOSEST_LOWER_THEN_HIGHER)
                        ).build()
                    )
                    .build()
                val group = UseCaseGroup.Builder().addUseCase(preview).addUseCase(camera)
                viewFinder.viewPort?.let { group.setViewPort(it) }
                val cameraProvider = provider.get()
                val back = CameraSelector.DEFAULT_BACK_CAMERA
                val lens = if (cameraProvider.hasCamera(back)) back else CameraSelector.DEFAULT_FRONT_CAMERA
                viewFinder.previewStreamState.observe(this) { state ->
                    streaming = state == PreviewView.StreamState.STREAMING
                    if (streaming) {
                        cameraFailed = false
                        notice.visibility = View.GONE
                    }
                    updateShutter()
                }
                val bound = cameraProvider.bindToLifecycle(this, lens, group.build())
                imageCapture = camera
                bound.cameraInfo.cameraState.observe(this) { state ->
                    if (state.error != null && !streaming) showCameraFailure()
                }
            } catch (_: Exception) {
                showCameraFailure()
            }
        }, executor)
    }

    private fun takePhoto() {
        val capture = imageCapture ?: return
        if (!streaming || pendingPhoto != null || cameraFailed) return
        val photo = try {
            File.createTempFile("delivery-proof-", ".jpg", cacheDir)
        } catch (_: Exception) {
            showCaptureError()
            return
        }
        pendingPhoto = photo
        notice.visibility = View.GONE
        updateShutter()
        viewFinder.display?.let { capture.targetRotation = it.rotation }
        capture.takePicture(
            ImageCapture.OutputFileOptions.Builder(photo).build(),
            ContextCompat.getMainExecutor(this),
            object : ImageCapture.OnImageSavedCallback {
                override fun onImageSaved(output: ImageCapture.OutputFileResults) {
                    pendingPhoto = null
                    if (isDestroyed || isFinishing) {
                        photo.delete()
                        return
                    }
                    setResult(RESULT_OK, Intent().putExtra(PHOTO_URI, Uri.fromFile(photo).toString()))
                    finish()
                }

                override fun onError(exception: ImageCaptureException) {
                    photo.delete()
                    pendingPhoto = null
                    if (!isDestroyed && !isFinishing) showCaptureError()
                }
            }
        )
    }

    override fun onDestroy() {
        pendingPhoto?.delete()
        super.onDestroy()
    }

    private fun showCameraFailure() {
        cameraFailed = true
        showCaptureError()
    }

    private fun showCaptureError() {
        notice.text = text("failure")
        notice.visibility = View.VISIBLE
        updateShutter()
    }

    private fun updateShutter() {
        shutter.isEnabled = streaming && pendingPhoto == null && !cameraFailed
        shutter.alpha = if (shutter.isEnabled) 1f else 0.45f
    }

    private fun text(key: String) = intent.getStringExtra(key).orEmpty()
    private fun label(value: String, size: Float) = TextView(this).apply {
        text = value
        textSize = size
        setTextColor(Color.WHITE)
        gravity = Gravity.CENTER
    }

    private fun circle(color: Int, outlined: Boolean = false) = GradientDrawable().apply {
        shape = GradientDrawable.OVAL
        setColor(color)
        if (outlined) setStroke(dp(2), Color.WHITE)
    }

    private fun dp(value: Int): Int = (value * resources.displayMetrics.density + 0.5f).toInt()

    private class FramingGuide(context: Context) : View(context) {
        private val density = resources.displayMetrics.density
        private val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = 0xE6FFFFFF.toInt()
            strokeWidth = 2f * density
        }

        init { importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO }

        override fun onDraw(canvas: Canvas) {
            super.onDraw(canvas)
            val inset = 28 * density
            val corner = 20 * density
            for (x in floatArrayOf(inset, width - inset)) {
                for (y in floatArrayOf(height * 0.29f, height * 0.70f)) {
                    canvas.drawLine(x, y, x + if (x == inset) corner else -corner, y, paint)
                    canvas.drawLine(x, y, x, y + if (y < height / 2f) corner else -corner, paint)
                }
            }
        }
    }

    companion object {
        const val PHOTO_URI = "deliveryPhotoUri"
    }
}
