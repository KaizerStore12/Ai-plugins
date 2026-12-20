-- RuStudio AI companion plugin for Roblox Studio desktop.
-- Configure BACKEND_URL and PLUGIN_TOKEN before installing.
local BACKEND_URL = "https://YOUR-DEPLOYED-SITE.example.com"
local PLUGIN_TOKEN = "PASTE_THE_SAME_PLUGIN_ACCESS_TOKEN_HERE"

local HttpService = game:GetService("HttpService")
local ServerScriptService = game:GetService("ServerScriptService")

local toolbar = plugin:CreateToolbar("RuStudio AI")
local toggleButton = toolbar:CreateButton("OpenRuStudioAI", "Open RuStudio AI assistant", "rbxassetid://4458901886")

local widgetInfo = DockWidgetPluginGuiInfo.new(
    Enum.InitialDockState.Right, false, false, 380, 520, 320, 360
)
local widget = plugin:CreateDockWidgetPluginGui("RuStudioAIWidget", widgetInfo)
widget.Title = "RuStudio AI"

local function make(className, props, parent)
    local obj = Instance.new(className)
    for k, v in pairs(props) do obj[k] = v end
    obj.Parent = parent
    return obj
end

local root = make("Frame", {
    Size = UDim2.fromScale(1, 1),
    BackgroundColor3 = Color3.fromRGB(11, 16, 29),
    BorderSizePixel = 0
}, widget)

make("UICorner", {CornerRadius = UDim.new(0, 10)}, root)
local title = make("TextLabel", {
    Size = UDim2.new(1, -24, 0, 42), Position = UDim2.fromOffset(12, 8),
    BackgroundTransparency = 1, Text = "✦  RuStudio AI",
    TextColor3 = Color3.fromRGB(225, 238, 255), TextSize = 20,
    Font = Enum.Font.GothamBold, TextXAlignment = Enum.TextXAlignment.Left
}, root)

local output = make("TextBox", {
    Position = UDim2.fromOffset(12, 58), Size = UDim2.new(1, -24, 1, -164),
    BackgroundColor3 = Color3.fromRGB(17, 27, 45), TextColor3 = Color3.fromRGB(220, 233, 250),
    PlaceholderText = "Jawaban AI akan muncul di sini...", Text = "",
    TextSize = 13, Font = Enum.Font.Code, TextWrapped = true,
    TextXAlignment = Enum.TextXAlignment.Left, TextYAlignment = Enum.TextYAlignment.Top,
    ClearTextOnFocus = false, MultiLine = true
}, root)
make("UICorner", {CornerRadius = UDim.new(0, 8)}, output)

local input = make("TextBox", {
    Position = UDim2.new(0, 12, 1, -96), Size = UDim2.new(1, -24, 0, 38),
    BackgroundColor3 = Color3.fromRGB(22, 36, 59), TextColor3 = Color3.new(1,1,1),
    PlaceholderText = "Tanya tentang Luau...", Text = "", TextSize = 13,
    Font = Enum.Font.Gotham, ClearTextOnFocus = false
}, root)
make("UICorner", {CornerRadius = UDim.new(0, 8)}, input)

local ask = make("TextButton", {
    Position = UDim2.new(0, 12, 1, -50), Size = UDim2.new(0.5, -18, 0, 36),
    BackgroundColor3 = Color3.fromRGB(48, 123, 240), TextColor3 = Color3.new(1,1,1),
    Text = "Kirim", TextSize = 14, Font = Enum.Font.GothamBold
}, root)
make("UICorner", {CornerRadius = UDim.new(0, 8)}, ask)

local insert = make("TextButton", {
    Position = UDim2.new(0.5, 6, 1, -50), Size = UDim2.new(0.5, -18, 0, 36),
    BackgroundColor3 = Color3.fromRGB(31, 53, 82), TextColor3 = Color3.new(1,1,1),
    Text = "Buat Script", TextSize = 14, Font = Enum.Font.GothamBold
}, root)
make("UICorner", {CornerRadius = UDim.new(0, 8)}, insert)

local status = make("TextLabel", {
    Position = UDim2.new(0, 12, 1, -122), Size = UDim2.new(1, -24, 0, 18),
    BackgroundTransparency = 1, Text = "Siap • AgentRouter",
    TextColor3 = Color3.fromRGB(130, 157, 190), TextSize = 11,
    Font = Enum.Font.Gotham, TextXAlignment = Enum.TextXAlignment.Left
}, root)

local lastAnswer = ""
local conversation = {}

local function askAI()
    local prompt = input.Text
    if prompt:gsub("%s", "") == "" then return end
    table.insert(conversation, {role = "user", content = prompt})
    status.Text = "Menghubungi RuStudio AI..."
    ask.Active = false
    local body = HttpService:JSONEncode({messages = conversation})
    local ok, response = pcall(function()
        return HttpService:RequestAsync({
            Url = BACKEND_URL .. "/api/chat",
            Method = "POST",
            Headers = {
                ["Content-Type"] = "application/json",
                ["x-rustudio-client"] = "roblox-plugin",
                ["x-rustudio-plugin-token"] = PLUGIN_TOKEN
            },
            Body = body
        })
    end)
    ask.Active = true
    if not ok or not response.Success then
        status.Text = "Gagal terhubung. Periksa URL, token, dan HTTP access."
        output.Text = "Request gagal. Pastikan backend online dan URL benar."
        return
    end
    local decodedOk, data = pcall(function() return HttpService:JSONDecode(response.Body) end)
    if not decodedOk or not data.reply then
        status.Text = "Respons server tidak valid."
        output.Text = response.Body
        return
    end
    lastAnswer = data.reply
    table.insert(conversation, {role = "assistant", content = lastAnswer})
    output.Text = lastAnswer
    input.Text = ""
    status.Text = "Jawaban diterima • Salin atau buat Script"
end

ask.MouseButton1Click:Connect(askAI)
input.FocusLost:Connect(function(enterPressed)
    if enterPressed then askAI() end
end)

insert.MouseButton1Click:Connect(function()
    if lastAnswer == "" then
        status.Text = "Belum ada jawaban untuk dibuat menjadi Script."
        return
    end
    -- Extract the first fenced code block if present.
    local code = lastAnswer:match("```[%w_%-]*%s*\n(.-)```") or lastAnswer
    local scriptObject = Instance.new("Script")
    scriptObject.Name = "RuStudioGeneratedScript"
    scriptObject.Source = code
    scriptObject.Parent = ServerScriptService
    status.Text = "Script dibuat di ServerScriptService. Periksa sebelum menjalankan."
end)

toggleButton.Click:Connect(function()
    widget.Enabled = not widget.Enabled
end)
