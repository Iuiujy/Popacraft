package dev.popacraft.core;

import net.minecraft.network.RegistryFriendlyByteBuf;
import net.minecraft.network.codec.ByteBufCodecs;
import net.minecraft.network.codec.StreamCodec;
import net.minecraft.network.protocol.common.custom.CustomPacketPayload;
import net.minecraft.resources.Identifier;

public final class PopaPayloads {
    public static final int PROTOCOL_VERSION = 1;
    public static final int CAPABILITY_SERVER_COMPONENT = 1;

    private PopaPayloads() {}

    public record Hello() implements CustomPacketPayload {
        public static final Type<Hello> TYPE =
                new Type<>(Identifier.fromNamespaceAndPath(PopaCraft.MOD_ID, "hello"));
        public static final StreamCodec<RegistryFriendlyByteBuf, Hello> CODEC =
                StreamCodec.unit(new Hello());

        @Override
        public Type<? extends CustomPacketPayload> type() { return TYPE; }
    }

    public record Status(int protocolVersion, int capabilities) implements CustomPacketPayload {
        public static final Type<Status> TYPE =
                new Type<>(Identifier.fromNamespaceAndPath(PopaCraft.MOD_ID, "status"));
        public static final StreamCodec<RegistryFriendlyByteBuf, Status> CODEC =
                StreamCodec.composite(
                        ByteBufCodecs.VAR_INT, Status::protocolVersion,
                        ByteBufCodecs.VAR_INT, Status::capabilities,
                        Status::new
                );

        @Override
        public Type<? extends CustomPacketPayload> type() { return TYPE; }
    }
}
