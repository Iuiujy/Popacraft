package dev.popacraft.client;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;

public final class PopaApiClient {
    public record Conversation(String id, String title) {}

    private static final String API_BASE = System.getProperty(
            "popacraft.apiBaseUrl", "https://popacraft-api.2196525070.workers.dev"
    );
    private static final HttpClient HTTP = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();
    private static volatile String status = "API 尚未检查";
    private static volatile String socialStatus = "未登录";
    private static volatile String accountName = "";
    private static volatile String token = null;
    private static volatile String currentConversation = null;
    private static volatile List<String> servers = List.of();
    private static volatile List<String> friends = List.of();
    private static volatile List<Conversation> conversations = List.of();
    private static volatile List<String> messages = List.of();

    private PopaApiClient() {}

    public static String getStatus() { return status; }
    public static List<String> getServers() { return servers; }
    public static String getSocialStatus() { return socialStatus; }
    public static String getAccountName() { return accountName; }
    public static List<String> getFriends() { return friends; }
    public static List<Conversation> getConversations() { return conversations; }
    public static List<String> getMessages() { return messages; }

    public static void refreshServers() {
        status = "正在连接 Popacraft API…";
        HttpRequest request;
        try {
            request = HttpRequest.newBuilder(URI.create(API_BASE + "/v1/servers?limit=20"))
                    .timeout(Duration.ofSeconds(10)).header("Accept", "application/json").GET().build();
        } catch (IllegalArgumentException error) {
            status = "API 地址无效";
            return;
        }
        HTTP.sendAsync(request, HttpResponse.BodyHandlers.ofString()).thenAccept(response -> {
            if (response.statusCode() != 200) { status = "服务器繁忙或 API 不可用（HTTP " + response.statusCode() + "）"; return; }
            try {
                JsonObject root = JsonParser.parseString(response.body()).getAsJsonObject();
                JsonArray entries = root.getAsJsonArray("servers");
                List<String> next = new ArrayList<>();
                if (entries != null) entries.forEach(element -> {
                    JsonObject server = element.getAsJsonObject();
                    next.add(value(server,"name","Unknown")+"  |  "+value(server,"server_address","地址未填写")+"  |  "+value(server,"game_version","版本未知")+" / "+value(server,"loader","other"));
                });
                servers = List.copyOf(next);
                status = next.isEmpty() ? "目录暂时没有公开服务器" : "已载入 " + next.size() + " 个服务器";
            } catch (RuntimeException error) { status = "服务器目录响应格式无效"; }
        }).exceptionally(error -> { status = "无法连接 Popacraft API"; return null; });
    }

    public static void login(String username, String password) {
        socialStatus = "正在登录…";
        JsonObject body = new JsonObject(); body.addProperty("username",username); body.addProperty("password",password);
        send("POST","/v1/auth/login",body,false).thenAccept(result -> {
            if(result.error!=null){socialStatus=result.error;return;}
            token=value(result.json,"token","");
            if(token.isEmpty()){socialStatus="登录响应无效";return;}
            loadProfileAndSocial();
        });
    }

    public static void registerOffline(String username, String password) {
        socialStatus = "正在创建离线账号…";
        JsonObject body = new JsonObject(); body.addProperty("username", username); body.addProperty("password", password);
        send("POST", "/v1/auth/register", body, false).thenAccept(result -> {
            if (result.error != null) { socialStatus = result.error; return; }
            token = value(result.json, "token", "");
            if (token.isEmpty()) { socialStatus = "注册响应无效"; return; }
            loadProfileAndSocial();
        });
    }

    private static void loadProfileAndSocial() {
        send("GET","/v1/me/profile",null,true).thenAccept(result -> {
            if(result.error!=null){socialStatus=result.error;return;}
            JsonObject profile=result.json.getAsJsonObject("profile");
            accountName=value(profile,"displayName",value(profile,"username","Popa"));
            socialStatus="已登录："+accountName;
            refreshSocial();
        });
    }

    public static void logout() {
        if(token!=null)send("POST","/v1/auth/logout",new JsonObject(),true);
        token=null;accountName="";currentConversation=null;friends=List.of();conversations=List.of();messages=List.of();socialStatus="已退出登录";
    }

    public static void refreshSocial() {
        if(token==null){socialStatus="请先登录";return;}
        send("GET","/v1/friends",null,true).thenAccept(result -> {
            if(result.error!=null){socialStatus=result.error;return;}
            JsonArray rows=result.json.getAsJsonArray("friends");List<String> next=new ArrayList<>();
            if(rows!=null)rows.forEach(x->{JsonObject f=x.getAsJsonObject();next.add(value(f,"displayName",value(f,"username","Player"))+"  @"+value(f,"username",""));});
            friends=List.copyOf(next);
        });
        send("GET","/v1/conversations",null,true).thenAccept(result -> {
            if(result.error!=null){socialStatus=result.error;return;}
            JsonArray rows=result.json.getAsJsonArray("conversations");List<Conversation> next=new ArrayList<>();
            if(rows!=null)rows.forEach(x->{JsonObject c=x.getAsJsonObject();next.add(new Conversation(value(c,"id",""),value(c,"other_display_name",value(c,"other_username","Conversation"))));});
            conversations=List.copyOf(next);
        });
    }

    public static void sendFriendRequest(String accountOrUsername) {
        JsonObject body=new JsonObject();body.addProperty("username",accountOrUsername);
        send("POST","/v1/friends/requests",body,true).thenAccept(result->{socialStatus=result.error==null?"好友请求已发送":result.error;refreshSocial();});
    }

    public static void openConversation(String accountId) {
        JsonObject body=new JsonObject();body.addProperty("accountId",accountId);
        send("POST","/v1/conversations/direct",body,true).thenAccept(result->{
            if(result.error!=null){socialStatus=result.error;return;}
            currentConversation=value(result.json,"conversationId","");
            loadMessages();
        });
    }

    public static void selectConversation(String id) {
        currentConversation=id;
        loadMessages();
    }

    public static void loadMessages() {
        if(token==null||currentConversation==null)return;
        send("GET","/v1/conversations/"+currentConversation+"/messages?limit=40",null,true).thenAccept(result->{
            if(result.error!=null){socialStatus=result.error;return;}
            JsonArray rows=result.json.getAsJsonArray("messages");List<String> next=new ArrayList<>();
            if(rows!=null)rows.forEach(x->{JsonObject m=x.getAsJsonObject();next.add(value(m,"body","（已删除）"));});
            messages=List.copyOf(next);
            JsonObject read=new JsonObject();send("POST","/v1/conversations/"+currentConversation+"/read",read,true);
        });
    }

    public static void sendMessage(String text) {
        if(currentConversation==null||text==null||text.isBlank())return;
        JsonObject body=new JsonObject();body.addProperty("body",text);body.addProperty("clientNonce",UUID.randomUUID().toString());
        send("POST","/v1/conversations/"+currentConversation+"/messages",body,true).thenAccept(result->{
            socialStatus=result.error==null?"消息已发送":result.error;
            loadMessages();refreshSocial();
        });
    }

    private record ApiResult(JsonObject json,String error) {}
    private static CompletableFuture<ApiResult> send(String method,String path,JsonObject body,boolean authorized) {
        try {
            HttpRequest.Builder builder=HttpRequest.newBuilder(URI.create(API_BASE+path)).timeout(Duration.ofSeconds(12)).header("Accept","application/json");
            if(authorized&&token!=null)builder.header("Authorization","Bearer "+token);
            if(body!=null)builder.header("Content-Type","application/json").method(method,HttpRequest.BodyPublishers.ofString(body.toString()));
            else builder.method(method,HttpRequest.BodyPublishers.noBody());
            return HTTP.sendAsync(builder.build(),HttpResponse.BodyHandlers.ofString()).thenApply(response->{
                JsonObject value;
                try{value=JsonParser.parseString(response.body()).getAsJsonObject();}catch(RuntimeException e){value=new JsonObject();}
                if(response.statusCode()<200||response.statusCode()>=300)return new ApiResult(value,value.has("message")?value.get("message").getAsString():value.has("error")?value.get("error").getAsString():"HTTP "+response.statusCode());
                return new ApiResult(value,null);
            }).exceptionally(error->new ApiResult(new JsonObject(),"无法连接 Popacraft API"));
        }catch(IllegalArgumentException error){return CompletableFuture.completedFuture(new ApiResult(new JsonObject(),"API 地址无效"));}
    }

    private static String value(JsonObject object,String key,String fallback) {
        return object!=null&&object.has(key)&&!object.get(key).isJsonNull()?object.get(key).getAsString():fallback;
    }
}
