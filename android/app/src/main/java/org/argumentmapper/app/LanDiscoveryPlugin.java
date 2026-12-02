package org.argumentmapper.app;

import android.content.Context;
import android.net.nsd.NsdManager;
import android.net.nsd.NsdServiceInfo;
import android.os.Handler;
import android.os.Looper;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.nio.charset.StandardCharsets;
import java.util.ArrayDeque;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Finds maps shared from the desktop app on the same Wi-Fi. The desktop app announces each
 * shared map over mDNS as "_argmap._tcp"; Android's NsdManager finds and resolves them, and
 * every change is sent to the web app as a "hosts" event.
 */
@CapacitorPlugin(name = "LanDiscovery")
public class LanDiscoveryPlugin extends Plugin {
    private static final String TYPE = "_argmap._tcp.";

    private NsdManager nsd;
    private NsdManager.DiscoveryListener listener;
    private final Handler main = new Handler(Looper.getMainLooper());
    /** Found maps by service name. */
    private final Map<String, JSObject> hosts = new LinkedHashMap<>();
    /** NsdManager resolves one service at a time. */
    private final ArrayDeque<NsdServiceInfo> toResolve = new ArrayDeque<>();
    private boolean resolving = false;

    @PluginMethod
    public void start(PluginCall call) {
        if (listener != null) {
            call.resolve(snapshot());
            return;
        }
        nsd = (NsdManager) getContext().getSystemService(Context.NSD_SERVICE);
        if (nsd == null) {
            call.reject("Network discovery is not available on this device.");
            return;
        }
        listener = new NsdManager.DiscoveryListener() {
            @Override public void onDiscoveryStarted(String type) {}
            @Override public void onDiscoveryStopped(String type) {}
            @Override public void onStartDiscoveryFailed(String type, int code) { main.post(() -> listener = null); }
            @Override public void onStopDiscoveryFailed(String type, int code) {}

            @Override
            public void onServiceFound(NsdServiceInfo info) {
                main.post(() -> {
                    toResolve.add(info);
                    resolveNext();
                });
            }

            @Override
            public void onServiceLost(NsdServiceInfo info) {
                main.post(() -> {
                    if (hosts.remove(info.getServiceName()) != null) emit();
                });
            }
        };
        try {
            nsd.discoverServices(TYPE, NsdManager.PROTOCOL_DNS_SD, listener);
        } catch (Exception e) {
            listener = null;
            call.reject("Could not look for shared maps: " + e.getMessage());
            return;
        }
        call.resolve(snapshot());
    }

    @PluginMethod
    public void stop(PluginCall call) {
        stopDiscovery();
        call.resolve();
    }

    @Override
    protected void handleOnDestroy() {
        stopDiscovery();
    }

    private void stopDiscovery() {
        if (nsd != null && listener != null) {
            try {
                nsd.stopServiceDiscovery(listener);
            } catch (Exception ignored) {
                // Already stopped.
            }
        }
        listener = null;
        toResolve.clear();
        hosts.clear();
    }

    private void resolveNext() {
        if (resolving || nsd == null) return;
        NsdServiceInfo next = toResolve.poll();
        if (next == null) return;
        resolving = true;
        try {
            nsd.resolveService(next, new NsdManager.ResolveListener() {
                @Override
                public void onResolveFailed(NsdServiceInfo info, int code) {
                    main.post(() -> {
                        resolving = false;
                        // Busy: try this one again after the others.
                        if (code == NsdManager.FAILURE_ALREADY_ACTIVE) main.postDelayed(() -> { toResolve.add(info); resolveNext(); }, 300);
                        resolveNext();
                    });
                }

                @Override
                public void onServiceResolved(NsdServiceInfo info) {
                    main.post(() -> {
                        resolving = false;
                        add(info);
                        resolveNext();
                    });
                }
            });
        } catch (Exception e) {
            resolving = false;
            resolveNext();
        }
    }

    private void add(NsdServiceInfo info) {
        InetAddress host = info.getHost();
        // The web app joins over IPv4 (what the desktop app shows and listens on).
        if (!(host instanceof Inet4Address)) return;
        JSObject h = new JSObject();
        h.put("name", info.getServiceName());
        h.put("address", host.getHostAddress());
        h.put("port", info.getPort());
        h.put("title", txt(info, "title"));
        h.put("hostName", txt(info, "by").isEmpty() ? txt(info, "host") : txt(info, "by"));
        hosts.put(info.getServiceName(), h);
        emit();
    }

    private static String txt(NsdServiceInfo info, String key) {
        try {
            byte[] v = info.getAttributes().get(key);
            return v == null ? "" : new String(v, StandardCharsets.UTF_8);
        } catch (Exception e) {
            return "";
        }
    }

    private JSObject snapshot() {
        JSArray list = new JSArray();
        for (JSObject h : hosts.values()) list.put(h);
        JSObject r = new JSObject();
        r.put("hosts", list);
        return r;
    }

    private void emit() {
        notifyListeners("hosts", snapshot());
    }
}
