package br.grupo9.restaurante;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.Build;
import com.getcapacitor.*;
import com.getcapacitor.annotation.*;
import java.net.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.*;

@CapacitorPlugin(name = "Instalacao", permissions = {
    @Permission(alias = "rede", strings = { "android.permission.ACCESS_LOCAL_NETWORK" })
})
public class InstalacaoPlugin extends Plugin {
    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private SharedPreferences prefs() { return getContext().getSharedPreferences("restaurante-conexao", Context.MODE_PRIVATE); }
    private boolean mesa() { return getContext().getPackageName().endsWith(".mesa"); }
    private String endereco(String text) throws Exception {
        URI u = new URI(text);
        String host = u.getHost();
        boolean local = "localhost".equals(host) || "127.0.0.1".equals(host) || "::1".equals(host);
        if (host != null && host.matches("[0-9.]+")) {
            String[] parts = host.split("\\.");
            if (parts.length == 4) {
                int a = Integer.parseInt(parts[0]), b = Integer.parseInt(parts[1]);
                boolean valid = true;
                for (String part : parts) { int n = Integer.parseInt(part); valid &= n >= 0 && n <= 255; }
                local |= valid && (a == 10 || a == 192 && b == 168 || a == 172 && b >= 16 && b <= 31);
            }
        }
        if (host == null || u.getUserInfo() != null || u.getQuery() != null || u.getFragment() != null || !"/api".equals(u.getPath()) || !("https".equals(u.getScheme()) || "http".equals(u.getScheme()) && local)) throw new Exception("Endereço inválido.");
        return u.toString();
    }
    private String token(PluginCall call, String address) {
        String value = call.getString("token", "");
        if (value.isEmpty() && address.equals(prefs().getString("apiUrl", ""))) value = prefs().getString("token", "");
        return value;
    }
    private void validarToken(String value) throws Exception {
        if (mesa() && !value.matches("[A-Za-z0-9._~-]{32,}")) throw new Exception("Informe a credencial do tablet fornecida no servidor.");
    }
    @PluginMethod public void ler(PluginCall call) {
        JSObject result = new JSObject();
        String address = prefs().getString("apiUrl", "");
        result.put("apiUrl", address);
        result.put("configurado", !address.isEmpty() && (!mesa() || !prefs().getString("token", "").isEmpty()));
        call.resolve(result);
    }
    @PluginMethod public void salvar(PluginCall call) {
        try {
            String address = endereco(call.getString("apiUrl", "")), token = token(call, address);
            validarToken(token);
            if (!prefs().edit().putString("apiUrl", address).putString("token", token).commit()) throw new Exception("Falha ao salvar configuração.");
            call.resolve();
        } catch (Exception e) { call.reject(e.getMessage()); }
    }
    @PluginMethod public void testar(PluginCall call) {
        if (Build.VERSION.SDK_INT >= 37 && getPermissionState("rede") != PermissionState.GRANTED) {
            requestPermissionForAlias("rede", call, "redeAutorizada"); return;
        }
        testarRede(call);
    }
    @PermissionCallback private void redeAutorizada(PluginCall call) {
        if (getPermissionState("rede") != PermissionState.GRANTED) { call.reject("Permita acesso à rede local para conectar ao restaurante."); return; }
        testarRede(call);
    }
    private void testarRede(PluginCall call) {
        executor.execute(() -> {
            JSObject result = new JSObject();
            try {
                String address = endereco(call.getString("apiUrl", "")), token = token(call, address);
                validarToken(token);
                JSObject health = http(address, "/health", "GET", null, "", null);
                if (health.getInteger("status") != 200 || !"restaurante-api".equals(health.getJSObject("data").getString("service"))) throw new Exception("Servidor do restaurante não encontrado.");
                if (http(address, "/ready", "GET", null, "", null).getInteger("status") != 200) throw new Exception("Servidor ligado, mas banco indisponível.");
                if (mesa() && http(address, "/acessos/dispositivo", "GET", null, token, null).getInteger("status") != 200) throw new Exception("Credencial inválida ou mesa não cadastrada.");
                result.put("ok", true); result.put("message", "Servidor e banco conectados.");
            } catch (Exception e) { result.put("ok", false); result.put("message", "Falha na conexão: " + e.getMessage()); }
            call.resolve(result);
        });
    }
    @PluginMethod public void request(PluginCall call) {
        executor.execute(() -> {
            try {
                if (!mesa()) throw new Exception("Transporte restrito ao tablet.");
                String path = call.getString("path", ""), method = call.getString("method", "GET");
                boolean access = path.matches("/acessos/(mesa|dispositivo)") && (method.equals("GET") || method.equals("POST") || method.equals("DELETE") && path.equals("/acessos/mesa"));
                boolean menu = method.equals("GET") && path.matches("/cardapio/(categorias(/detalhes)?|produtos(/[1-9][0-9]*)?(\\?categoria=[A-Za-z0-9_-]{1,32})?)");
                boolean order = path.matches("/atendimentos/[1-9][0-9]*/(pedidos|extrato|fechamento|chamados|solicitar-fechamento)") && (method.equals("GET") || method.equals("POST"));
                boolean health = method.equals("GET") && path.matches("/(health|ready)");
                if (!(access || menu || order || health)) throw new Exception("Operação não permitida.");
                boolean device = path.equals("/acessos/dispositivo") || path.equals("/acessos/mesa") && method.equals("POST");
                String credential = device ? prefs().getString("token", "") : call.getString("sessionToken", "");
                if (!health && !credential.matches("[A-Za-z0-9._~-]{32,}")) throw new Exception("Credencial ausente.");
                String key = call.getString("idempotencyKey");
                if (key != null && !key.matches("[A-Za-z0-9_-]{16,128}")) throw new Exception("Chave inválida.");
                call.resolve(http(endereco(prefs().getString("apiUrl", "")), path, method, call.getObject("body"), credential, key));
            } catch (Exception e) { call.reject("Não foi possível acessar o servidor. Verifique a conexão."); }
        });
    }
    private JSObject http(String address, String path, String method, JSObject body, String credential, String key) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(address + path).openConnection();
        c.setInstanceFollowRedirects(false); c.setConnectTimeout(12000); c.setReadTimeout(12000); c.setRequestMethod(method);
        if (!credential.isEmpty()) c.setRequestProperty("Authorization", "Bearer " + credential);
        if (key != null) c.setRequestProperty("Idempotency-Key", key);
        try {
            if (body != null) {
                byte[] bytes = body.toString().getBytes(StandardCharsets.UTF_8);
                if (bytes.length > 32768) throw new Exception("Requisição muito grande.");
                c.setDoOutput(true); c.setRequestProperty("Content-Type", "application/json");
                try (OutputStream out = c.getOutputStream()) { out.write(bytes); }
            }
            int code = c.getResponseCode(); JSObject result = new JSObject(); result.put("status", code);
            if (code != 204) {
                InputStream stream = code >= 400 ? c.getErrorStream() : c.getInputStream();
                if (stream == null) throw new IOException("Resposta vazia.");
                try (BufferedReader reader = new BufferedReader(new InputStreamReader(stream, StandardCharsets.UTF_8))) {
                    StringBuilder text = new StringBuilder(); String line;
                    while ((line = reader.readLine()) != null) { text.append(line); if (text.length() > 5_000_000) throw new IOException("Resposta muito grande."); }
                    result.put("data", new org.json.JSONTokener(text.toString()).nextValue());
                }
            }
            return result;
        } finally { c.disconnect(); }
    }
    @Override protected void handleOnDestroy() { executor.shutdownNow(); }
}
