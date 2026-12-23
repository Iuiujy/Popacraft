package dev.popacraft.client;

import dev.popacraft.core.PopaCraft;
import dev.popacraft.core.PopaPayloads;
import net.fabricmc.api.ClientModInitializer;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientTickEvents;
import net.fabricmc.fabric.api.client.keybinding.v1.KeyBindingHelper;
import net.fabricmc.fabric.api.client.networking.v1.ClientPlayConnectionEvents;
import net.fabricmc.fabric.api.client.networking.v1.ClientPlayNetworking;
import com.mojang.blaze3d.platform.InputConstants;
import net.minecraft.client.KeyMapping;
import net.minecraft.resources.Identifier;
import net.minecraft.network.chat.Component;
import org.lwjgl.glfw.GLFW;

public final class PopaCraftClient implements ClientModInitializer {
    private static final KeyMapping.Category KEY_CATEGORY = KeyMapping.Category.register(
            Identifier.fromNamespaceAndPath(PopaCraft.MOD_ID, "main")
    );

    public enum ServerState { DISCONNECTED, CHECKING, CONNECTED, LIMITED, INCOMPATIBLE }

    private static volatile ServerState serverState = ServerState.DISCONNECTED;

    public static ServerState getServerState() { return serverState; }

    public static Component getStatusText() {
        return switch (serverState) {
            case DISCONNECTED -> Component.literal("Not connected to a server");
            case CHECKING -> Component.literal("Checking server capabilities...");
            case CONNECTED -> Component.literal("Popacraft server component detected");
            case LIMITED -> Component.literal("Limited mode: this server has no Popacraft component");
            case INCOMPATIBLE -> Component.literal("Incompatible Popacraft protocol version");
        };
    }

    @Override
    public void onInitializeClient() {
        KeyMapping openTabletKey = KeyBindingHelper.registerKeyBinding(new KeyMapping(
                "key.popacraft.open_tablet", InputConstants.Type.KEYSYM, GLFW.GLFW_KEY_P, KEY_CATEGORY
        ));

        ClientTickEvents.END_CLIENT_TICK.register(client -> {
            while (openTabletKey.consumeClick()) {
                if (client.screen == null) client.setScreen(new PopaCraftScreen());
            }
        });

        ClientPlayNetworking.registerGlobalReceiver(PopaPayloads.Status.TYPE, (payload, context) -> {
            if (payload.protocolVersion() != PopaPayloads.PROTOCOL_VERSION) {
                serverState = ServerState.INCOMPATIBLE;
            } else if ((payload.capabilities() & PopaPayloads.CAPABILITY_SERVER_COMPONENT) != 0) {
                serverState = ServerState.CONNECTED;
            } else {
                serverState = ServerState.LIMITED;
            }
        });

        ClientPlayConnectionEvents.JOIN.register((handler, sender, client) -> {
            if (ClientPlayNetworking.getSendable().contains(PopaPayloads.Hello.TYPE.id())) {
                serverState = ServerState.CHECKING;
                ClientPlayNetworking.send(new PopaPayloads.Hello());
            } else {
                serverState = ServerState.LIMITED;
                PopaCraft.LOGGER.info("Server has no Popacraft component; entering limited mode.");
            }
        });

        ClientPlayConnectionEvents.DISCONNECT.register((handler, client) ->
                serverState = ServerState.DISCONNECTED
        );

        PopaCraft.LOGGER.info("Popacraft client initialized. Press P to open the tablet.");
    }
}
