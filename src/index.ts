/** 
 * Markdown 转 HTML 和图片 - 飞书字段捷径插件 （授权版）
 * 
 * 1. 功能说明：
 *    1.1 接收用户输入的 Markdown 文本或附件文件
 *    1.2 支持两种输入方式：直接文本输入、文件上传
 *    1.3 自动识别输入类型并转换为标准格式
 *    1.4 调用后端服务转换为 HTML 页面和图片
 *    1.5 提供完整的错误处理和参数验证
 * 
 * 2. 项目信息：
 *    2.1 项目名称：Markdown 转 HTML 和图片
 *    2.2 版本：v1.0.0
 *    2.3 环境：生产环境
 *    2.4 更新时间：2025.10.18
 * 
 * 3. 技术特性：
 *    3.1 双输入支持：文本内容 + 文件附件
 *    3.2 自动类型识别：智能判断输入类型
 *    3.3 内容清理转义：确保 JSON 传输安全
 *    3.4 飞书深度集成：完整集成飞书字段捷径框架
 *    3.5 规范化输出：统一的 JSON 响应格式
 */

// ==================== 1. 模块引入区域 ====================

// 1.1 引入飞书插件开发SDK
const { 
    basekit,           // 📝 基础工具包
    FieldComponent,    // 🔧 字段组件类型
    FieldType,         // 📊 字段数据类型
    FieldCode,         // 🛡️ 返回状态码
    AuthorizationType,  // 🔐 授权类型
    field              // 🌍 国际化支持
} = require('@lark-opdev/block-basekit-server-api');

// 1.2 获取国际化翻译函数
const { t } = field;

// 1.3 白名单配置
basekit.addDomainList([
    'base-api.aimaxhug.com' 
]);

// ==================== 2. 常量配置区域 ====================

// 2.1 外部AI大模型API地址
const AI_SERVICE_URL = 'https://base-api.aimaxhug.com/api/v1/mdToImage'; // 生产环境

// 2.2 请求头配置
const REQUEST_HEADERS = {
    'Content-Type': 'application/json',
    'User-Agent': 'Feishu-Field-Kit/1.0',
    'x-feishu-plugin': 'true'  //飞书插件标识
};

// ==================== 3. 工具函数区域 ====================

/**
 * 3.1 调试日志函数
 * @description 输出结构化调试日志，支持两种调用方式，兼容飞书沙箱环境
 * @param {string | object} stepOrData - 日志步骤描述或日志对象
 * @param {any} data - 日志数据（可选）
 */
function debugLog(stepOrData: string | object, data?: any) {
    // 格式化时间戳为易读格式：2025-10-18 10:02:14
    const now = new Date();
    
    // 手动补零函数（避免 padStart 兼容性问题）
    const pad = (num: number, size: number = 2): string => {
        let s = String(num);
        while (s.length < size) { s = '0' + s; }
        return s;
    };
    
    const timestamp = now.getFullYear() + '-' +
        pad(now.getMonth() + 1) + '-' +
        pad(now.getDate()) + ' ' +
        pad(now.getHours()) + ':' +
        pad(now.getMinutes()) + ':' +
        pad(now.getSeconds());
    
    let logData: any = {
        timestamp: timestamp
    };
    
    // 如果第一个参数是对象，直接使用（兼容旧的调用方式）
    if (typeof stepOrData === 'object') {
        logData = {
            ...logData,
            ...stepOrData
        };
    } else {
        // 如果第一个参数是字符串，作为 step
        logData.step = stepOrData;
        if (data !== undefined) {
            logData.data = data;
        }
    }
    
    console.log(JSON.stringify(logData));
}

/**
 * 3.2 参数验证函数
 * @param {Object} params - 用户输入参数
 * @returns {Object} 验证结果 {isValid: boolean, errorMessage: string}
 */
function validateParams(params) {
    const { message } = params;

    // 校验message是否存在
    if (!message) {
        return { isValid: false, errorMessage: 'markdown参数不能为空' };
    }

    // 校验message是否为数组
    if (!Array.isArray(message)) {
        return { isValid: false, errorMessage: 'markdown参数格式错误' };
    }

    // 校验数组不为空
    if (message.length === 0) {
        return { isValid: false, errorMessage: 'markdown内容不能为空' };
    }

    return { isValid: true };
}

/**
 * 清理和格式化Markdown内容
 * 最小化处理原则：仅统一换行符格式，保留所有空行、空格和缩进
 * 不做任何转义处理（统一由后端处理）
 * @param {string} content - 原始Markdown内容
 * @returns {string} 格式化后的Markdown内容
 */
function cleanMarkdownContent(content) {
    if (!content || typeof content !== 'string') {
        return '';
    }

    let cleanedContent = content
        // 统一换行符格式（Windows → Unix）
        .replace(/\r\n/g, '\n')
        .replace(/\r/g, '\n');
    return cleanedContent;
}

/**
 * 3.2 构建API请求体
 * @param {Object} params - 用户输入参数
 * @returns {Object} 标准化的API请求体
 */
function buildRequestBody(params) {
    const { message } = params;

    // 判断输入类型
    const firstItem = message[0];

    let requestBody: any = {};

    // 检查是文本输入还是附件上传
    if (firstItem.type === 'text') {
        // 情况1：用户输入纯文本 Markdown
        // 将所有文本片段合并成一个完整的字符串
        const markdownContent = message
            .filter(item => item.type === 'text')
            .map(item => item.text)
            .join('');

        // 清理和转义Markdown内容，确保JSON传输安全
        const cleanedContent = cleanMarkdownContent(markdownContent);

        requestBody = {
            markdown: {
                type: 'content',
                content: cleanedContent || null  // 空值使用 null
            }
        };

    } else if (firstItem.tmp_url || firstItem.url) {
        // 情况2：用户上传 Markdown 附件
        // 直接传递文件URL给后端处理
        const fileUrl = firstItem.tmp_url || firstItem.url;

        requestBody = {
            markdown: {
                type: 'url',
                url: fileUrl || null,  // 空值使用 null
                fileName: firstItem.name || null,  // 空值使用 null，不用空字符串
                fileSize: firstItem.size || 0
            }
        };

    } else {
        throw new Error('不支持的markdown输入格式');
    }

    return requestBody;
}

/**
 * 3.3 创建错误响应
 * @param {string} errorMessage - 错误消息
 * @returns {Object} 标准化错误响应
 */
function createErrorResponse(errorMessage) {
    return {
        code: FieldCode.Error,
        data: `错误：${errorMessage}`
    };
}

/**
 * 3.4 安全提取后端响应数据
 * @param {Object} result - API响应结果
 * @returns {Object} 提取的数据对象 {htmlUrl: string | null, imageUrl: string | null}
 */
function extractResponseData(result) {
    // 后端返回格式: { code: 200, message: "ok", data: { htmlUrl: "...", imageUrl: "..." } }
    // data 可能为 null

    let htmlUrl = null;
    let imageUrl = null;

    if (result && typeof result === 'object' && result.data && typeof result.data === 'object') {
        htmlUrl = result.data.htmlUrl || null;
        imageUrl = result.data.imageUrl || null;
    }

    return {
        htmlUrl,
        imageUrl
    };
}

// ==================== 4. 飞书插件配置区域 ====================

basekit.addField({
    // 自动更新配置
    options: {
        disableAutoUpdate: false, // false=开启自动更新
    },
    // ==================== 4.1授权模块配置 ====================
     authorizations: [
        {
            id: 'aimaxhug_auth',
            platform: 'aimaxhug',
            type: AuthorizationType.HeaderBearerToken,
            required: true,
            instructionsUrl: 'https://aimaxhug.com/',
            label: t('api_key_label'),
            tooltips: [{
                type: 'link',
                text: t('api_key_tooltip'),
                link: 'https://zhikemax.feishu.cn/wiki/L26mwubn8i5c65kYgSocKVNenpd',
            }], //增加提示信息
            icon: {
                light: 'https://yinshan-1300111615.cos.ap-chengdu.myqcloud.com/aimaxhug/logo.png',
                dark: 'https://yinshan-1300111615.cos.ap-chengdu.myqcloud.com/aimaxhug/logo.png'
            }
        }
    ],

    // ==================== 4.2 国际化配置 (i18n) ====================
    i18n: {
        messages: {
            // 中文语言包 (zh-CN)
            'zh-CN': {
                // 授权配置
                'api_key_label': 'AimaxHug API密钥 - 请输入sk-开头的API密钥',
                'api_key_tooltip': '如何获取 API 密钥',
                
                // 表单字段标签
                'markdown_label': ' Markdown文本',
                'markdown_placeholder': '选择需转换的文本或附件',
                
                // 返回结果标题
                'result_id': 'id',
                'result_html_url': 'Html地址',
                'result_image_url': '图片地址',

                // 提示信息
                'prompt_message': '若文本中含有外部url地址，请选择附件的形式上传'
            },
            // 英文语言包 (en-US)
            'en-US': {
                // 授权配置
                'api_key_label': 'AimaxHug API Key - Please enter API key starting with sk-',
                'api_key_tooltip': 'How to get API Key',
                
                // 表单字段标签
                'markdown_label': 'Markdown Text',
                'markdown_placeholder': 'Select text or attachment to convert',
                
                // 返回结果标题
                'result_id': 'id',
                'result_html_url': 'HTML URL',
                'result_image_url': 'Image URL',

                // 提示信息
                'prompt_message': 'If the text contains external url addresses, please select the attachment form'
            },
            // 日语语言包 (ja-JP)
            'ja-JP': {
                // 授权配置
                'api_key_label': 'AimaxHug APIキー - sk-で始まるAPIキーを入力してください',
                'api_key_tooltip': 'APIキーの取得方法',
                
                // 表单字段标签
                'markdown_label': 'Markdownテキスト',
                'markdown_placeholder': '変換するテキストまたは添付ファイルを選択',
                
                // 返回结果标题
                'result_id': 'id',
                'result_html_url': 'HTML URL',
                'result_image_url': '画像URL',

                // 提示信息
                'prompt_message': 'テキストに外部URLアドレスが含まれている場合は、添付フォームを選択してください'
            }
        }
    },

    // ==================== 4.3 用户输入表单配置 ====================
    formItems: [
        {
            // 字段选择组件
            key: 'message',
            label: t('markdown_label'),
            component: FieldComponent.FieldSelect,
            props: { // 输入框占位符
                placeholder: t('markdown_placeholder'), //提示文字
                supportType: [FieldType.Attachment, FieldType.Text]// 设置支持的字段类型为文本
            },
            validator: { required: true }, // 是否必须填写
            tooltips: [
                {
                    type: 'text',
                    content: t('prompt_message')
                }
            ]
        },
    ],
    // ==================== 4.4 返回结果配置 ====================
    resultType: {
        type: FieldType.Object,
        extra: {
            icon: {
                light: 'https://lf3-static.bytednsdoc.com/obj/eden-cn/eqgeh7upeubqnulog/chatbot.svg',
            },
            properties: [
                {
                    key: 'id',
                    isGroupByKey: true,// 要有个isGroupByKey
                    type: FieldType.Text,
                    title: t('result_id'),
                    hidden: true,

                },
                {
                    key: 'htmlUrl',
                    type: FieldType.Text,
                    title: t('result_html_url'),
                },
                {
                    key: 'imageUrl',
                    type: FieldType.Text,
                    title: t('result_image_url'),
                    primary: true,// 要有个primary，primary和isGroupByKey可以是同一个字段
                },
            ],
        },
    },

    // ==================== 4.4 核心执行函数 ====================
    /**
     * 4.5.1 插件执行函数 - 处理用户请求并转发到AI大模型
     * @param {Object} formItemParams - 用户输入的表单参数
     * @param {Object} context - 飞书插件上下文
     * @returns {Promise<Object>} 处理结果的Promise对象,执行结果 {code: FieldCode, data: string}
     */
    execute: async (formItemParams, context) => {
        try {
            // ==================== 第一步：参数提取与验证 ====================

            // 提取用户输入参数（飞书框架会自动处理授权）
            // const { message } = formItemParams;
            // 表单参数验证
            const validation = validateParams(formItemParams);
            if (!validation.isValid) {
                return createErrorResponse(validation.errorMessage || '参数校验失败');
            }


            // ==================== 第二步：构建请求数据 ====================

            // 构建标准化的API请求体（飞书框架会自动添加授权信息）
            const requestBody = buildRequestBody(formItemParams);

            // ==================== 第三步：发送HTTP请求 ====================

            // 发送POST请求到外部AI大模型服务，使用授权机制
            const response = await context.fetch(
                AI_SERVICE_URL,
                {
                    method: 'POST',
                    headers: REQUEST_HEADERS, 
                    body: JSON.stringify(requestBody)
                },
                'aimaxhug_auth' // 使用授权ID，框架会自动添加Authorization头
            );

            // 记录HTTP请求状态
            debugLog({
                '===001 HTTP请求完成': {
                    status: response.status,
                    ok: response.ok
                }
            });

            // ==================== 第四步：解析响应 ====================

            // 解析 JSON 响应
            if (!response.ok) {
                let errorBody = null;
                try { errorBody = await response.json(); } catch (e) { }
                const errMsg = (errorBody && (errorBody.message || errorBody.error?.code)) || response.statusText || '服务处理失败';
                
                debugLog({
                    '===002 HTTP请求失败': {
                        status: response.status,
                        error: errMsg
                    }
                });
                
                return createErrorResponse(`HTTP错误(${response.status}): ${errMsg}`);
            }
            
            const result = await response.json();

            // ==================== 第五步：后端状态码检查 ====================

            // 后端返回格式: { code: 200, message: "ok", data: {...} }
            const statusVal = (typeof result.status === 'number') ? result.status
                : (typeof result.code === 'number' ? result.code : undefined);
            if (!result || typeof result !== 'object' || typeof statusVal !== 'number') {
                debugLog({
                     '===003 响应格式错误': { 
                        resultType: typeof result
                     } 
                    });
                return createErrorResponse('服务器返回了无效的响应格式');
            }

            // 检查后端业务状态码
            if (statusVal !== 200) {
                let errorMessage = result.message || '服务处理失败';

                // 根据不同的状态码提供具体错误信息
                switch (statusVal) {
                    case 400:
                        errorMessage = `请求参数错误：${result.message || '请检查请求参数格式和必填字段'}`;
                        break;
                    case 401:
                        errorMessage = `认证失败：${result.message || '请检查API Key是否正确'}`;
                        break;
                    case 500:
                        errorMessage = `服务器内部错误：${result.message || '请联系技术支持'}`;
                        break;
                }

                debugLog({
                    '===004 后端返回错误': {
                        code: statusVal,
                        message: result.message
                    }
                });

                return createErrorResponse(errorMessage);
            }

            // ==================== 第六步：提取响应数据 ====================

            const { htmlUrl, imageUrl } = extractResponseData(result);

            // ==================== 第七步：返回成功结果 ====================

            return {
                        code: FieldCode.Success,
                data: {
                    id: `success_${Date.now()}`,
                    htmlUrl: htmlUrl || null,
                    imageUrl: imageUrl || null
                }
            };
            
        } catch (error) {
            // ==================== 异常处理区域 ====================

            debugLog({
                '===005 执行异常': {
                    errorName: error.name,
                    errorMessage: error.message
                }
            });

            // 根据错误类型返回不同的错误信息
            if (error.name === 'TypeError' && error.message.includes('fetch')) {
                return createErrorResponse(`网络连接失败: ${error.message}`);
            }

            // 专门处理FetchError类型的网络超时错误
            if (error.name === 'FetchError') {
                if (error.message.includes('ETIMEDOUT')) {
                    return createErrorResponse(`网络请求超时: ${error.message}`);
                }
                return createErrorResponse(`网络请求失败: ${error.message}`);
            }

            if (error.name === 'SyntaxError') {
                return createErrorResponse(`响应解析失败: ${error.message}`);
            }

            // 通用错误处理
            return createErrorResponse(`服务内部错误: ${error.message || '未知错误'}`);
        }
    },
});

// ==================== 5. 模块导出区域 ====================
// 5.1 导出配置好的basekit实例

module.exports = basekit;