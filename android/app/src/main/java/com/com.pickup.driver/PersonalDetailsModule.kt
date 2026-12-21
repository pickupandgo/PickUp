package com.multipleride.driver

import android.app.DatePickerDialog
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import com.facebook.react.bridge.*
import java.security.KeyStore
import java.util.Calendar
import java.util.Locale
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

class PersonalDetailsModule(private val ctx: ReactApplicationContext) : ReactContextBaseJavaModule(ctx) {
    override fun getName() = "PersonalDetails"
    private val prefs by lazy { ctx.getSharedPreferences("kycDrafts", 0) }
    private val key by lazy {
        val alias = "kyc.profile.v1"
        val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        store.getKey(alias, null) as? SecretKey ?: KeyGenerator.getInstance("AES", "AndroidKeyStore").run {
            init(KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build())
            generateKey()
        }
    }

    @ReactMethod
    fun saveDraft(id: String, text: String?, promise: Promise) {
        try {
            if (text == null) {
                promise.resolve(prefs.edit().remove(id).commit())
                return
            }
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.ENCRYPT_MODE, key)
            cipher.updateAAD(id.toByteArray())
            val payload = cipher.iv + cipher.doFinal(text.toByteArray())
            promise.resolve(prefs.edit().putString(id, Base64.encodeToString(payload, Base64.NO_WRAP)).commit())
        } catch (_: Exception) { promise.resolve(false) }
    }

    @ReactMethod
    fun readDraft(id: String, promise: Promise) {
        try {
            val value = prefs.getString(id, null) ?: return promise.resolve(null)
            val bytes = Base64.decode(value, Base64.NO_WRAP)
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(128, bytes, 0, 12))
            cipher.updateAAD(id.toByteArray())
            promise.resolve(String(cipher.doFinal(bytes, 12, bytes.size - 12), Charsets.UTF_8))
        } catch (_: Exception) {
            prefs.edit().remove(id).apply()
            promise.resolve(null)
        }
    }

    @ReactMethod
    fun pickBirthDate(year: Int, month: Int, day: Int, promise: Promise) = pickDate(year, month, day, promise, false)

    @ReactMethod
    fun pickExpiryDate(year: Int, month: Int, day: Int, promise: Promise) = pickDate(year, month, day, promise, true)

    private fun pickDate(year: Int, month: Int, day: Int, promise: Promise, expiry: Boolean) {
        UiThreadUtil.runOnUiThread {
            val activity = ctx.currentActivity
            if (activity == null || activity.isFinishing) { promise.resolve(null); return@runOnUiThread }
            val today = Calendar.getInstance()
            val picker = DatePickerDialog(activity, { _, y, m, d ->
                promise.resolve(String.format(Locale.US, "%02d/%02d/%04d", d, m + 1, y))
            }, year, month - 1, day)
            if (expiry) {
                today.add(Calendar.DAY_OF_YEAR, 1)
                picker.datePicker.minDate = today.timeInMillis
            } else picker.datePicker.maxDate = today.timeInMillis
            picker.setOnCancelListener { promise.resolve(null) }
            picker.show()
        }
    }
}
