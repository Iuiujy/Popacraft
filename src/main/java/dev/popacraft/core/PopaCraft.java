package dev.popacraft.core;

import net.fabricmc.api.ModInitializer;
import net.fabricmc.fabric.api.networking.v1.PayloadTypeRegistry;
import net.fabricmc.fabric.api.networking.v1.ServerPlayNetworking;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

public final class PopaCraft implements ModInitializer {
    public static final String MOD_ID = "popacraft";
    public static final Logger LOGGER = LoggerFactory.getLogger(MOD_ID);

    @Override
    public void onInitialize() {
        PayloadTypeRegistry.playC2S().register(PopaPayloads.Hello.TYPE, PopaPayloads.Hello.CODEC);
        PayloadTypeRegistry.playS2C().register(PopaPayloads.Status.TYPE, PopaPayloads.Status.CODEC);

        ServerPlayNetworking.registerGlobalReceiver(PopaPayloads.Hello.TYPE, (payload, context) ->
                ServerPlayNetworking.send(
                        context.player(),
                        new PopaPayloads.Status(PopaPayloads.PROTOCOL_VERSION, PopaPayloads.CAPABILITY_SERVER_COMPONENT)
                )
        );

        LOGGER.info("Popacraft core initialized (protocol {}).", PopaPayloads.PROTOCOL_VERSION);
    }
}
