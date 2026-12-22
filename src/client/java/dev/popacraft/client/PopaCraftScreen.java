package dev.popacraft.client;

import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.gui.components.Button;
import net.minecraft.network.chat.Component;

public final class PopaCraftScreen extends Screen {
    public PopaCraftScreen() { super(Component.literal("Popacraft")); }

    @Override
    protected void init() {
        int buttonWidth = 120;
        int x = (this.width - buttonWidth) / 2;
        int y = this.height / 2 + 34;
        this.addRenderableWidget(Button.builder(Component.literal("Close"), button -> this.onClose())
                .bounds(x, y, buttonWidth, 20).build());
    }

    @Override
    public void render(GuiGraphics graphics, int mouseX, int mouseY, float delta) {
        this.renderBackground(graphics, mouseX, mouseY, delta);
        graphics.drawCenteredString(this.font, "POPACRAFT", this.width / 2, this.height / 2 - 42, 0xFFFFFF);
        graphics.drawCenteredString(this.font, PopaCraftClient.getStatusText(),
                this.width / 2, this.height / 2 - 18, 0xD8E6FF);
        graphics.drawCenteredString(this.font,
                "P = open tablet | Server-linked features require the server component",
                this.width / 2, this.height / 2 + 10, 0xAAAAAA);
        super.render(graphics, mouseX, mouseY, delta);
    }

    @Override
    public boolean isPauseScreen() { return false; }
}
