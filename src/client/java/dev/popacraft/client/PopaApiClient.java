package dev.popacraft.client;

import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;

public final class PopaApiClient {
    private static final String API_BASE = System.getProperty(
            "popacraft.apiBaseUrl", "https://popacraft-api.2196525070.workers.dev"
    );
    private static final HttpClient HTTP = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(5))
            .build();
    private static volatile String status = "API 尚未检查";
    private static volatile List<String> servers = List.of();

    private PopaApiClient() {}

    public static String getStatus() { return status; }
    public static List<String> getServers() { return servers; }

    public static void refreshServers() {
        status = "正在连接 Popacraft API…";
        HttpRequest request;
        try {
            request = HttpRequest.newBuilder(URI.create(API_BASE + "/v1/servers?limit=20"))
                    .timeout(Duration.ofSeconds(10))
                    .header("Accept", "application/json")
                    .GET()
                    .build();
        } catch (IllegalArgumentException error) {
            status = "API 地址无效";
            return;
        }
        HTTP.sendAsync(request, HttpResponse.BodyHandlers.ofString())
                .thenAccept(response -> {
                    if (response.statusCode() != 200) {
                        status = "服务器繁忙或 API 不可用（HTTP " + response.statusCode() + "）";
                        return;
                    }
                    try {
                        JsonObject root = JsonParser.parseString(response.body()).getAsJsonObject();
                        var entries = root.getAsJsonArray("servers");
                        List<String> next = new ArrayList<>();
                        if (entries != null) {
                            entries.forEach(element -> {
                                JsonObject server = element.getAsJsonObject();
                                String name = value(server, "name", "Unknown");
                                String address = value(server, "server_address", "地址未填写");
                                String version = value(server, "game_version", "版本未知");
                                String loader = value(server, "loader", "other");
                                next.add(name + "  |  " + address + "  |  " + version + " / " + loader);
                            });
                        }
                        servers = List.copyOf(next);
                        status = next.isEmpty() ? "目录暂时没有公开服务器" : "已载入 " + next.size() + " 个服务器";
                    } catch (RuntimeException error) {
                        status = "服务器目录响应格式无效";
                    }
                })
                .exceptionally(error -> {
                    status = "无法连接 Popacraft API";
                    return null;
                });
    }

    private static String value(JsonObject object, String key, String fallback) {
        return object.has(key) && !object.get(key).isJsonNull()
                ? object.get(key).getAsString() : fallback;
    }
}
