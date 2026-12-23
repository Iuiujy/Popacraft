package dev.popacraft.client;

import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.gui.components.Button;
import net.minecraft.client.gui.components.EditBox;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.input.MouseButtonEvent;
import net.minecraft.network.chat.Component;
import net.minecraft.network.chat.Style;
import net.minecraft.util.FormattedCharSequence;

import java.util.List;

public final class PopaSocialScreen extends Screen {
    private final Screen parent;
    private EditBox username;
    private EditBox password;
    private EditBox friendTarget;
    private EditBox message;

    public PopaSocialScreen(Screen parent) {
        super(Component.literal("Popacraft Tapa"));
        this.parent = parent;
    }

    @Override
    protected void init() {
        username = new EditBox(this.font, 18, 48, 190, 20, Component.literal("Username"));
        username.setMaxLength(16);
        username.setHint(Component.literal("Username"));
        password = new EditBox(this.font, 216, 48, 190, 20, Component.literal("Password"));
        password.setMaxLength(128);
        password.setHint(Component.literal("Password"));
        password.addFormatter((value, index) -> FormattedCharSequence.forward("*".repeat(value.length()), Style.EMPTY));
        this.addRenderableWidget(username);
        this.addRenderableWidget(password);
        this.addRenderableWidget(Button.builder(Component.literal("Sign in"), button -> {
            PopaApiClient.login(username.getValue(), password.getValue());
            password.setValue("");
        }).bounds(414, 48, 78, 20).build());
        this.addRenderableWidget(Button.builder(Component.literal("Register"), button -> {
            PopaApiClient.registerOffline(username.getValue(), password.getValue());
            password.setValue("");
        }).bounds(496, 48, 78, 20).build());
        this.addRenderableWidget(Button.builder(Component.literal("Refresh"), button -> PopaApiClient.refreshSocial())
                .bounds(578, 48, 82, 20).build());
        this.addRenderableWidget(Button.builder(Component.literal("Sign out"), button -> PopaApiClient.logout())
                .bounds(594, 72, 82, 20).build());

        friendTarget = new EditBox(this.font, 18, 90, 210, 20, Component.literal("Username or account ID"));
        friendTarget.setMaxLength(64);
        friendTarget.setHint(Component.literal("Username or account ID"));
        this.addRenderableWidget(friendTarget);
        this.addRenderableWidget(Button.builder(Component.literal("Add friend"), button -> {
            if (!friendTarget.getValue().isBlank()) PopaApiClient.sendFriendRequest(friendTarget.getValue().trim());
        }).bounds(236, 90, 100, 20).build());
        this.addRenderableWidget(Button.builder(Component.literal("Start DM"), button -> {
            if (!friendTarget.getValue().isBlank()) PopaApiClient.openConversation(friendTarget.getValue().trim());
        }).bounds(344, 90, 100, 20).build());

        message = new EditBox(this.font, 230, this.height - 52, Math.max(180, this.width - 340), 20, Component.literal("Message"));
        message.setMaxLength(2000);
        message.setHint(Component.literal("Write a message…"));
        this.addRenderableWidget(message);
        this.addRenderableWidget(Button.builder(Component.literal("Send"), button -> {
            if (!message.getValue().isBlank()) {
                PopaApiClient.sendMessage(message.getValue());
                message.setValue("");
            }
        }).bounds(this.width - 100, this.height - 52, 78, 20).build());
        this.addRenderableWidget(Button.builder(Component.literal("Back"), button -> this.minecraft.setScreen(parent))
                .bounds(18, this.height - 28, 78, 20).build());
    }

    @Override
    public void render(GuiGraphics graphics, int mouseX, int mouseY, float delta) {
        this.renderBackground(graphics, mouseX, mouseY, delta);
        graphics.drawCenteredString(this.font, "TAPA · FRIENDS & OFFLINE MESSAGES", this.width / 2, 16, 0xFFFFFF);
        graphics.drawString(this.font, PopaApiClient.getSocialStatus(), 18, 28, 0x9ED7FF);
        graphics.drawString(this.font, "Friends", 18, 124, 0xFFFFFF);
        graphics.drawString(this.font, "Conversations (click to open)", 230, 124, 0xFFFFFF);
        graphics.drawString(this.font, "Messages", 470, 124, 0xFFFFFF);

        List<String> friends = PopaApiClient.getFriends();
        for (int i = 0; i < Math.min(friends.size(), 12); i++) {
            graphics.drawString(this.font, friends.get(i), 18, 144 + i * 14, 0xE5E5E5);
        }
        List<PopaApiClient.Conversation> conversations = PopaApiClient.getConversations();
        for (int i = 0; i < Math.min(conversations.size(), 12); i++) {
            graphics.drawString(this.font, conversations.get(i).title(), 230, 144 + i * 14, 0x9ED7FF);
        }
        List<String> messages = PopaApiClient.getMessages();
        int start = Math.max(0, messages.size() - 14);
        for (int i = start; i < messages.size(); i++) {
            String line = messages.get(i).replace("\n", " ");
            if (line.length() > 42) line = line.substring(0, 39) + "...";
            graphics.drawString(this.font, line, 470, 144 + (i - start) * 14, 0xE5E5E5);
        }
        graphics.drawString(this.font, "Offline accounts need no email. Save your password; forgotten passwords cannot be recovered.", 18, this.height - 66, 0xAAAAAA);
        super.render(graphics, mouseX, mouseY, delta);
    }

    @Override
    public boolean mouseClicked(MouseButtonEvent event, boolean doubleClick) {
        double mouseX = event.x();
        double mouseY = event.y();
        if (mouseX >= 230 && mouseX <= 455 && mouseY >= 144 && mouseY < 144 + 12 * 14) {
            int index = (int) ((mouseY - 144) / 14);
            List<PopaApiClient.Conversation> conversations = PopaApiClient.getConversations();
            if (index >= 0 && index < conversations.size()) {
                PopaApiClient.selectConversation(conversations.get(index).id());
                return true;
            }
        }
        return super.mouseClicked(event, doubleClick);
    }

    @Override
    public boolean isPauseScreen() { return false; }
}
