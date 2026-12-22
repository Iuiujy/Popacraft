package dev.popacraft.core;

import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import net.fabricmc.api.ModInitializer;
import net.fabricmc.fabric.api.networking.v1.PayloadTypeRegistry;
import net.fabricmc.fabric.api.networking.v1.ServerPlayNetworking;
import net.fabricmc.fabric.api.command.v2.CommandRegistrationCallback;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.command.argument.StringArgumentType;
import net.minecraft.server.MinecraftServer;
import net.minecraft.server.command.CommandManager;
import net.minecraft.server.command.ServerCommandSource;
import net.minecraft.network.chat.Component;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.io.OutputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.PosixFilePermission;
import java.time.Duration;
import java.util.EnumSet;
import java.util.Properties;
import java.util.concurrent.CompletableFuture;

public final class PopaCraft implements ModInitializer {
    public static final String MOD_ID = "popacraft";
    public static final Logger LOGGER = LoggerFactory.getLogger(MOD_ID);
    private static final String API_BASE = System.getProperty(
            "popacraft.apiBaseUrl", "https://popacraft-api.2196525070.workers.dev"
    );
    private static final HttpClient HTTP = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(5))
            .build();

    @Override
    public void onInitialize() {
        PayloadTypeRegistry.playC2S().register(PopaPayloads.Hello.TYPE, PopaPayloads.Hello.CODEC);
        PayloadTypeRegistry.playS2C().register(PopaPayloads.Status.TYPE, PopaPayloads.Status.CODEC);
        ServerPlayNetworking.registerGlobalReceiver(PopaPayloads.Hello.TYPE, (payload, context) ->
                ServerPlayNetworking.send(context.player(),
                        new PopaPayloads.Status(PopaPayloads.PROTOCOL_VERSION, PopaPayloads.CAPABILITY_SERVER_COMPONENT)));

        CommandRegistrationCallback.EVENT.register((dispatcher, registryAccess, environment) ->
                dispatcher.register(CommandManager.literal("popacraft")
                        .then(CommandManager.literal("claim")
                                .then(CommandManager.argument("code", StringArgumentType.word())
                                        .executes(context -> {
                                            ServerCommandSource source = context.getSource();
                                            if (source.getEntity() != null) {
                                                source.sendError(Component.literal("Run this one-time claim command from the server console."));
                                                return 0;
                                            }
                                            String claimCode = StringArgumentType.getString(context, "code");
                                            source.sendFeedback(() -> Component.literal("Redeeming Popacraft server claim…"), false);
                                            redeemClaim(claimCode, source.getServer(), source);
                                            return 1;
                                        })))));
        LOGGER.info("Popacraft core initialized (protocol {}).", PopaPayloads.PROTOCOL_VERSION);
    }

    private static void redeemClaim(String claimCode, MinecraftServer server, ServerCommandSource source) {
        JsonObject body = new JsonObject();
        body.addProperty("claimCode", claimCode);
        HttpRequest request = HttpRequest.newBuilder(URI.create(API_BASE + "/v1/servers/claims/complete"))
                .timeout(Duration.ofSeconds(15))
                .header("content-type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(body.toString()))
                .build();
        HTTP.sendAsync(request, HttpResponse.BodyHandlers.ofString())
                .thenAccept(response -> server.execute(() -> {
                    if (response.statusCode() != 201) {
                        source.sendError(Component.literal("Popacraft claim failed (HTTP " + response.statusCode() + "). Check the claim code and try again."));
                        return;
                    }
                    try {
                        JsonObject result = JsonParser.parseString(response.body()).getAsJsonObject();
                        JsonObject serverData = result.getAsJsonObject("server");
                        String serverId = serverData.get("id").getAsString();
                        String serverToken = result.get("serverToken").getAsString();
                        saveCredential(serverId, serverToken);
                        source.sendFeedback(() -> Component.literal("Popacraft server claimed. Credential saved to the server config directory."), false);
                    } catch (Exception error) {
                        source.sendError(Component.literal("Claim succeeded but the server credential could not be saved. Check server file permissions."));
                        LOGGER.error("Unable to persist Popacraft server credential", error);
                    }
                }))
                .exceptionally(error -> {
                    server.execute(() -> source.sendError(Component.literal("Unable to reach Popacraft API. Try again later.")));
                    LOGGER.warn("Popacraft claim request failed: {}", error.getClass().getSimpleName());
                    return null;
                });
    }

    private static void saveCredential(String serverId, String serverToken) throws Exception {
        Path path = FabricLoader.getInstance().getConfigDir().resolve("popacraft-server.properties");
        Properties properties = new Properties();
        properties.setProperty("serverId", serverId);
        properties.setProperty("serverToken", serverToken);
        try (OutputStream output = Files.newOutputStream(path)) {
            properties.store(output, "Popacraft server credential. Keep this file private; never commit or share it.");
        }
        try {
            Files.setPosixFilePermissions(path, EnumSet.of(PosixFilePermission.OWNER_READ, PosixFilePermission.OWNER_WRITE));
        } catch (UnsupportedOperationException ignored) {
            // Windows filesystems do not expose POSIX permissions.
        }
    }
}
