package dev.popacraft.client;

import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.gui.components.Button;
import net.minecraft.client.gui.components.EditBox;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.input.MouseButtonEvent;
import net.minecraft.network.chat.Component;

import java.util.List;

public final class PopaSocialScreen extends Screen {
    private final Screen parent;
    private EditBox nickname;
    private EditBox friendTarget;
    private EditBox message;

    public PopaSocialScreen(Screen parent) {
        super(Component.literal("Popacraft Tapa"));
        this.parent = parent;
    }

    @Override
    protected void init() {
        int inputWidth = Math.min(220, Math.max(120, this.width - 310));
        nickname = new EditBox(this.font, 18, 48, inputWidth, 20, Component.literal("Guest Nickname"));
        nickname.setMaxLength(32);
        nickname.setHint(Component.literal("游客昵称（可选，留空自动生成）"));
        this.addRenderableWidget(nickname);

        int bx = 18 + inputWidth + 8;
        this.addRenderableWidget(Button.builder(Component.literal("游客进入"), button ->
                PopaApiClient.guestLogin(nickname.getValue()))
                .bounds(bx, 48, 86, 20).build());
        this.addRenderableWidget(Button.builder(Component.literal("刷新"), button ->
                PopaApiClient.refreshSocial())
                .bounds(bx + 92, 48, 60, 20).build());
        this.addRenderableWidget(Button.builder(Component.literal("退出"), button ->
                PopaApiClient.logout())
                .bounds(bx + 158, 48, 60, 20).build());

        friendTarget = new EditBox(this.font, 18, 84, Math.min(220, Math.max(120, this.width - 250)), 20, Component.literal("Username or account ID"));
        friendTarget.setMaxLength(64);
        friendTarget.setHint(Component.literal("输入用户名或账号 ID"));
        this.addRenderableWidget(friendTarget);
        int fx = 18 + friendTarget.getWidth() + 8;
        this.addRenderableWidget(Button.builder(Component.literal("加好友"), button -> {
            if (!friendTarget.getValue().isBlank()) {
                PopaApiClient.sendFriendRequest(friendTarget.getValue().trim());
            }
        }).bounds(fx, 84, 72, 20).build());
        this.addRenderableWidget(Button.builder(Component.literal("发起私聊"), button -> {
            if (!friendTarget.getValue().isBlank()) {
                PopaApiClient.openConversation(friendTarget.getValue().trim());
            }
        }).bounds(fx + 78, 84, 80, 20).build());

        message = new EditBox(this.font, 230, this.height - 52, Math.max(140, this.width - 336), 20, Component.literal("Message"));
        message.setMaxLength(2000);
        message.setHint(Component.literal("输入私聊消息…"));
        this.addRenderableWidget(message);
        this.addRenderableWidget(Button.builder(Component.literal("发送"), button -> {
            if (!message.getValue().isBlank()) {
                PopaApiClient.sendMessage(message.getValue());
                message.setValue("");
            }
        }).bounds(this.width - 98, this.height - 52, 80, 20).build());
        this.addRenderableWidget(Button.builder(Component.literal("返回"), button ->
                this.minecraft.setScreen(parent))
                .bounds(18, this.height - 28, 78, 20).build());
    }

    @Override
    public void render(GuiGraphics graphics, int mouseX, int mouseY, float delta) {
        this.renderBackground(graphics, mouseX, mouseY, delta);
        graphics.drawCenteredString(this.font, "TAPA · 游客社交与离线私聊", this.width / 2, 14, 0xFFFFFF);
        graphics.drawString(this.font, PopaApiClient.getSocialStatus(), 18, 28, 0x9ED7FF);
        graphics.drawString(this.font, "好友", 18, 118, 0xFFFFFF);
        graphics.drawString(this.font, "会话（点击打开）", 230, 118, 0xFFFFFF);
        graphics.drawString(this.font, "消息", 460, 118, 0xFFFFFF);

        List<String> friends = PopaApiClient.getFriends();
        for (int i = 0; i < Math.min(friends.size(), 12); i++) {
            graphics.drawString(this.font, friends.get(i), 18, 138 + i * 14, 0xE5E5E5);
        }
        List<PopaApiClient.Conversation> conversations = PopaApiClient.getConversations();
        for (int i = 0; i < Math.min(conversations.size(), 12); i++) {
            graphics.drawString(this.font, conversations.get(i).title(), 230, 138 + i * 14, 0x9ED7FF);
        }
        List<String> messages = PopaApiClient.getMessages();
        int start = Math.max(0, messages.size() - 14);
        for (int i = start; i < messages.size(); i++) {
            String line = messages.get(i).replace("\n", " ");
            if (line.length() > 42) line = line.substring(0, 39) + "...";
            graphics.drawString(this.font, line, 460, 138 + (i - start) * 14, 0xE5E5E5);
        }
        graphics.drawString(this.font, "仅支持游客登录；Token 仅保存在内存中。", 18, this.height - 66, 0xAAAAAA);
        super.render(graphics, mouseX, mouseY, delta);
    }

    @Override
    public boolean mouseClicked(MouseButtonEvent event, boolean doubleClick) {
        double mouseX = event.x();
        double mouseY = event.y();
        if (mouseX >= 230 && mouseX <= 450 && mouseY >= 138 && mouseY < 138 + 12 * 14) {
            int index = (int) ((mouseY - 138) / 14);
            List<PopaApiClient.Conversation> conversations = PopaApiClient.getConversations();
            if (index >= 0 && index < conversations.size()) {
                PopaApiClient.selectConversation(conversations.get(index).id());
                return true;
            }
        }
        return super.mouseClicked(event, doubleClick);
    }

    @Override
    public boolean isPauseScreen() {
        return false;
    }
}
