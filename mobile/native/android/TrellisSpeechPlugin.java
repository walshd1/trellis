package __APP_ID__;

/* Wave H (offline speech engine; not built or run in CI here): the phone's own speech recogniser for Ramble / voice capture.
 * JS: app/js/ai/stt-native.js registers it in window.TrellisSttEngines (Settings → AI → Voice capture → Speech engine).
 * Privacy: only an on-device recogniser is used (SpeechRecognizer.createOnDeviceSpeechRecognizer, Android 12+, with
 * EXTRA_PREFER_OFFLINE as well), so the audio never leaves the phone; available() answers false where that isn't possible.
 * The recording is made by the web page; its 16 kHz mono 16-bit PCM is fed to the recogniser through a pipe with
 * EXTRA_AUDIO_SOURCE (Android 13+) in a segmented session that ends with the audio.
 *   available({lang}) → {available, onDevice, reason}
 *   transcribe({audio: base64 PCM16LE, sampleRate: 16000, lang: "en" | "" …}) → {text}
 *   cancel() → {}
 * scripts/setup-native.js copies this file into the Android project, fills in the package, registers the plugin in
 * MainActivity and adds the RECORD_AUDIO permission the recognition service checks. */

import android.content.Intent;
import android.media.AudioFormat;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.ParcelFileDescriptor;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.util.Base64;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.Locale;

@CapacitorPlugin(name = "TrellisSpeech")
public class TrellisSpeechPlugin extends Plugin {
    private final Handler main = new Handler(Looper.getMainLooper());
    private SpeechRecognizer current;
    private PluginCall pending;
    private ParcelFileDescriptor readEnd; // our copy of the pipe's read end, closed when the recognition ends

    private boolean onDeviceAvailable() {
        return Build.VERSION.SDK_INT >= 33 && SpeechRecognizer.isOnDeviceRecognitionAvailable(getContext());
    }

    @PluginMethod
    public void available(PluginCall call) {
        JSObject r = new JSObject();
        boolean ok = onDeviceAvailable();
        r.put("available", ok);
        r.put("onDevice", ok);
        r.put("reason", ok ? "" : (Build.VERSION.SDK_INT < 33 ? "needs Android 13 or later" : "no on-device recogniser installed"));
        call.resolve(r);
    }

    @PluginMethod
    public void transcribe(PluginCall call) {
        if (!onDeviceAvailable()) { call.reject("on-device speech recognition isn't available"); return; }
        final byte[] pcm;
        try { pcm = Base64.decode(call.getString("audio", ""), Base64.DEFAULT); } catch (IllegalArgumentException e) { call.reject("bad audio"); return; }
        if (pcm.length == 0) { call.reject("no audio"); return; }
        final int rate = call.getInt("sampleRate", 16000);
        final String lang = call.getString("lang", "");
        main.post(() -> start(call, pcm, rate, lang));
    }

    @PluginMethod
    public void cancel(PluginCall call) {
        main.post(() -> {
            if (current != null) { current.cancel(); finish(null, "cancelled"); }
            call.resolve(new JSObject());
        });
    }

    /** Runs on the main thread (SpeechRecognizer's rule): one recognition at a time, fed from a pipe written on a thread. */
    private void start(PluginCall call, byte[] pcm, int rate, String lang) {
        if (current != null) { call.reject("busy"); return; }
        final ParcelFileDescriptor[] pipe;
        try { pipe = ParcelFileDescriptor.createPipe(); } catch (Exception e) { call.reject("no pipe"); return; }
        pending = call; readEnd = pipe[0];
        current = SpeechRecognizer.createOnDeviceSpeechRecognizer(getContext());
        final StringBuilder text = new StringBuilder();
        current.setRecognitionListener(new RecognitionListener() {
            private void add(Bundle b) {
                ArrayList<String> m = b == null ? null : b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                if (m != null && !m.isEmpty() && m.get(0) != null && !m.get(0).trim().isEmpty()) { if (text.length() > 0) text.append(' '); text.append(m.get(0).trim()); }
            }
            @Override public void onSegmentResults(Bundle b) { add(b); }
            @Override public void onEndOfSegmentedSession() { finish(text.toString(), null); }
            @Override public void onResults(Bundle b) { add(b); finish(text.toString(), null); }
            @Override public void onError(int error) {
                // no match / speech timeout with some text already heard is a normal end of the audio
                if (text.length() > 0 || error == SpeechRecognizer.ERROR_NO_MATCH) finish(text.toString(), null);
                else finish(null, "recognition error " + error);
            }
            @Override public void onReadyForSpeech(Bundle b) {}
            @Override public void onBeginningOfSpeech() {}
            @Override public void onRmsChanged(float v) {}
            @Override public void onBufferReceived(byte[] b) {}
            @Override public void onEndOfSpeech() {}
            @Override public void onPartialResults(Bundle b) {}
            @Override public void onEvent(int t, Bundle b) {}
        });
        Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        i.putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE, lang == null || lang.isEmpty() ? Locale.getDefault().toLanguageTag() : lang);
        i.putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE, pipe[0]);
        i.putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_CHANNEL_COUNT, 1);
        i.putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_ENCODING, AudioFormat.ENCODING_PCM_16BIT);
        i.putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_SAMPLING_RATE, rate);
        i.putExtra(RecognizerIntent.EXTRA_SEGMENTED_SESSION, RecognizerIntent.EXTRA_AUDIO_SOURCE);
        current.startListening(i);
        new Thread(() -> {
            try (OutputStream out = new ParcelFileDescriptor.AutoCloseOutputStream(pipe[1])) { out.write(pcm); } catch (Exception e) { /* the recogniser closed its end */ }
        }).start();
    }

    /** End the running recognition: resolve with text, or reject with err. Main thread. */
    private void finish(String text, String err) {
        PluginCall c = pending; pending = null;
        if (current != null) { current.destroy(); current = null; }
        if (readEnd != null) { try { readEnd.close(); } catch (Exception e) { /* already closed */ } readEnd = null; }
        if (c == null) return;
        if (err != null) { c.reject(err); return; }
        JSObject r = new JSObject(); r.put("text", text == null ? "" : text); c.resolve(r);
    }
}
