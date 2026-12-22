package dev.popacraft.client;

import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.gui.components.Button;
import net.minecraft.network.chat.Component;

public final class PopaCraftScreen extends Screen {
    public PopaCraftScreen() { super(Component.literal("Popacraft")); }

    @Override
    protected void init() {
        int buttonWidth = 150;
        int x = (this.width - buttonWidth) / 2;
        int y = this.height - 52;
        this.addRenderableWidget(Button.builder(Component.literal("Refresh server directory"), button -> PopaApiClient.refreshServers())
                .bounds(x, y, buttonWidth, 20).build());
        this.addRenderableWidget(Button.builder(Component.literal("Tapa social"), button -> this.minecraft.setScreen(new PopaSocialScreen(this)))
                .bounds(x, y - 24, buttonWidth, 20).build());
        this.addRenderableWidget(Button.builder(Component.literal("Close"), button -> this.onClose())
                .bounds(x, y + 24, buttonWidth, 20).build());
        PopaApiClient.refreshServers();
    }

    @Override
    public void render(GuiGraphics graphics, int mouseX, int mouseY, float delta) {
        this.renderBackground(graphics, mouseX, mouseY, delta);
        graphics.drawCenteredString(this.font, "POPACRAFT", this.width / 2, 18, 0xFFFFFF);
        graphics.drawCenteredString(this.font, PopaCraftClient.getStatusText(),
                this.width / 2, 38, 0xD8E6FF);
        graphics.drawCenteredString(this.font, PopaApiClient.getStatus(),
                this.width / 2, 56, 0x9ED7FF);
        graphics.drawString(this.font, "PEPA · PUBLIC SERVER DIRECTORY", 18, 78, 0xFFFFFF);
        int y = 96;
        int maxRows = Math.max(0, (this.height - 158) / 14);
        var servers = PopaApiClient.getServers();
        if (servers.isEmpty()) {
            graphics.drawString(this.font, "No public servers yet.", 18, y, 0xAAAAAA);
        } else {
            for (int i = 0; i < Math.min(servers.size(), maxRows); i++) {
                graphics.drawString(this.font, servers.get(i), 18, y + i * 14, 0xE5E5E5);
            }
        }
        graphics.drawCenteredString(this.font,
                "P = open tablet | Server-linked features still require the server component",
                this.width / 2, this.height - 96, 0xAAAAAA);
        super.render(graphics, mouseX, mouseY, delta);
    }

    @Override
    public boolean isPauseScreen() { return false; }
}
