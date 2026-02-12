// Privacy Policy content - sourced from legal documentation package
// Last Updated: February 12, 2026

import type { LegalVersion } from "./terms";

export const privacyVersions: LegalVersion[] = [
  { version: "2026-02-12", date: "February 12, 2026", label: "Latest" },
  { version: "2026-01-16", date: "January 16, 2026" },
  { version: "2026-01-09", date: "January 9, 2026" },
];

// Current/Latest version content
const privacyContent_2026_02_12 = {
  en: {
    title: "Privacy Policy",
    lastUpdated: "February 12, 2026",
    sections: [
      {
        heading: "1. Information We Collect",
        content: `Personal Information:
• Email address (for authentication and waitlist notifications)
• Name (optional, for account display)
• Location data (browser geolocation for menu generation)

Non-Personal Information:
• Device information (browser type, OS)
• Usage data (features used, time spent)
• Generated menu content (not linked to identity unless saved)
• Menu-level feedback (thumbs up/down ratings, reason categories, optional comments)
• Public menu URLs and associated metadata
• Feedback context (menu ID, timestamp, browser/device info, current URL)`,
      },
      {
        heading: "2. How We Use Your Information",
        content: `• To generate personalized menus based on your location and preferences
• To provide account functionality and save your menus
• To notify you about feature updates (if you join the waitlist)
• To improve our AI models and service quality
• To ensure compliance with applicable laws
• To collect and analyze user feedback for product improvement and AI model refinement
• To enable public sharing of saved menus via unique URLs`,
      },
      {
        heading: "3. Location Data Handling",
        content: `• We access your browser's geolocation only with explicit permission
• Location data is stored temporarily during your session
• We do not maintain persistent location histories
• Location data is never sold to third parties`,
      },
      {
        heading: "4. AI-Generated Content",
        content: `• Menu content is generated based on your inputs but is not considered personal data
• Saved menus are associated with your account only if you choose to save them
• We may anonymize and aggregate menu data to improve our AI models
• Aggregated, anonymized feedback on AI-generated menus may be used to improve content quality and cultural accuracy`,
      },
      {
        heading: "5. Data Sharing",
        content: `We only share your information when:

• Required by law (valid subpoena, court order)
• With trusted service providers who process data on our behalf under strict confidentiality agreements (e.g., Google for authentication)
• In connection with a business transfer (merger, acquisition) with prior notice`,
      },
      {
        heading: "6. Data Retention",
        content: `Account information: Retained until you request deletion

Session data: Automatically deleted after 30 days of inactivity

Generated menus (unsaved): Deleted when you close your browser session

Saved menus: Retained until you delete your account, delete the specific menu, or downgrade to a plan with lower storage limits (e.g., Pro Host → Home Chef). In downgrade cases, excess menus remain viewable but cannot be edited or added beyond the new tier's limit.

Menu feedback: Retained indefinitely for product development unless you request deletion

Public menu URLs: Persist as long as the menu exists in our system`,
      },
      {
        heading: "7. Your Rights",
        content: `Depending on your jurisdiction, you may have the right to:

• Access your personal data
• Correct inaccurate information
• Delete your account and associated data
• Object to processing
• Withdraw consent (where applicable)

To exercise these rights, contact info@eatae.xyz`,
      },
      {
        heading: "8. Security Measures",
        content: `We implement industry-standard security practices including:

• Encryption of data in transit (TLS 1.3+)
• Regular security assessments
• Access controls limiting employee access to personal data
• Data minimization practices`,
      },
      {
        heading: "9. Children's Privacy",
        content: `The Service is not intended for users under 16 years of age. We do not knowingly collect personal information from children.`,
      },
      {
        heading: "10. International Data Transfers",
        content: `Your data may be processed in countries other than your residence. By using our Service, you consent to such transfers under appropriate safeguards.`,
      },
      {
        heading: "11. Policy Updates",
        content: `We will notify users of material changes via email or in-app notification. Continued use after changes constitutes acceptance.`,
      },
      {
        heading: "12. Contact Information",
        content: `Privacy inquiries: info@eatae.xyz
Data protection officer: info@eatae.xyz`,
      },
    ],
  },
  zh: {
    title: "隐私政策",
    lastUpdated: "2026年2月12日",
    sections: [
      {
        heading: "1. 我们收集的信息",
        content: `个人信息：
• 电子邮件地址（用于身份验证和等候名单通知）
• 姓名（可选，用于账户显示）
• 位置数据（浏览器地理位置用于菜单生成）

非个人信息：
• 设备信息（浏览器类型、操作系统）
• 使用数据（使用的功能、花费的时间）
• 生成的菜单内容（除非保存，否则不与身份关联）
• 菜单级别反馈（点赞/点踩评分、原因类别、可选评论）
• 公开菜单 URL 及相关元数据
• 反馈上下文（菜单 ID、时间戳、浏览器/设备信息、当前 URL）`,
      },
      {
        heading: "2. 我们如何使用您的信息",
        content: `• 根据您的位置和偏好生成个性化菜单
• 提供账户功能并保存您的菜单
• 通知您功能更新（如果您加入等候名单）
• 改进我们的 AI 模型和服务质量
• 确保遵守适用法律
• 收集和分析用户反馈以改进产品和 AI 模型
• 通过唯一 URL 实现已保存菜单的公开分享`,
      },
      {
        heading: "3. 位置数据处理",
        content: `• 我们仅在获得明确许可后才访问您浏览器的地理位置
• 位置数据在您的会话期间临时存储
• 我们不维护持久的位置历史记录
• 位置数据绝不会出售给第三方`,
      },
      {
        heading: "4. AI 生成内容",
        content: `• 菜单内容根据您的输入生成，但不被视为个人数据
• 保存的菜单仅在您选择保存时与您的账户关联
• 我们可能会匿名化和汇总菜单数据以改进我们的 AI 模型
• 汇总的、匿名化的 AI 生成菜单反馈可用于提高内容质量和文化准确性`,
      },
      {
        heading: "5. 数据共享",
        content: `我们仅在以下情况下共享您的信息：

• 法律要求（有效传票、法院命令）
• 与在严格保密协议下代表我们处理数据的受信任服务提供商（例如用于身份验证的 Google）
• 与业务转让（合并、收购）相关，并事先通知`,
      },
      {
        heading: "6. 数据保留",
        content: `账户信息：保留直到您请求删除

会话数据：30天不活动后自动删除

生成的菜单（未保存）：关闭浏览器会话时删除

已保存的菜单：保留直到您删除账户、删除特定菜单，或降级到存储限制较低的计划（例如，专业主厨 → 家庭厨师）。在降级情况下，超出的菜单仍可查看，但无法编辑或添加超出新层级限制的内容。

菜单反馈：除非您请求删除，否则为产品开发目的无限期保留

公开菜单 URL：只要菜单存在于我们的系统中就会持续存在`,
      },
      {
        heading: "7. 您的权利",
        content: `根据您所在的司法管辖区，您可能有权：

• 访问您的个人数据
• 更正不准确的信息
• 删除您的账户和相关数据
• 反对处理
• 撤回同意（如适用）

要行使这些权利，请联系 info@eatae.xyz`,
      },
      {
        heading: "8. 安全措施",
        content: `我们实施行业标准安全措施，包括：

• 传输中数据加密（TLS 1.3+）
• 定期安全评估
• 限制员工访问个人数据的访问控制
• 数据最小化实践`,
      },
      {
        heading: "9. 儿童隐私",
        content: `本服务不适用于16岁以下的用户。我们不会故意收集儿童的个人信息。`,
      },
      {
        heading: "10. 国际数据传输",
        content: `您的数据可能在您居住国以外的国家/地区处理。使用我们的服务即表示您同意在适当保障下进行此类传输。`,
      },
      {
        heading: "11. 政策更新",
        content: `我们将通过电子邮件或应用内通知用户重大变更。变更后继续使用即表示接受。`,
      },
      {
        heading: "12. 联系信息",
        content: `隐私咨询：info@eatae.xyz
数据保护官：info@eatae.xyz`,
      },
    ],
  },
};

// Previous version content (January 16, 2026)
const privacyContent_2026_01_16 = {
  en: {
    title: "Privacy Policy",
    lastUpdated: "January 16, 2026",
    sections: [
      {
        heading: "1. Information We Collect",
        content: `Personal Information:
• Email address (for authentication and waitlist notifications)
• Name (optional, for account display)
• Location data (browser geolocation for menu generation)

Non-Personal Information:
• Device information (browser type, OS)
• Usage data (features used, time spent)
• Generated menu content (not linked to identity unless saved)`,
      },
      {
        heading: "2. How We Use Your Information",
        content: `• To generate personalized menus based on your location and preferences
• To provide account functionality and save your menus
• To notify you about feature updates (if you join the waitlist)
• To improve our AI models and service quality
• To ensure compliance with applicable laws`,
      },
      {
        heading: "3. Location Data Handling",
        content: `• We access your browser's geolocation only with explicit permission
• Location data is stored temporarily during your session
• We do not maintain persistent location histories
• Location data is never sold to third parties`,
      },
      {
        heading: "4. AI-Generated Content",
        content: `• Menu content is generated based on your inputs but is not considered personal data
• Saved menus are associated with your account only if you choose to save them
• We may anonymize and aggregate menu data to improve our AI models`,
      },
      {
        heading: "5. Data Sharing",
        content: `We only share your information when:

• Required by law (valid subpoena, court order)
• With trusted service providers who process data on our behalf under strict confidentiality agreements (e.g., Google for authentication)
• In connection with a business transfer (merger, acquisition) with prior notice`,
      },
      {
        heading: "6. Data Retention",
        content: `Account information: Retained until you request deletion

Session data: Automatically deleted after 30 days of inactivity

Generated menus (unsaved): Deleted when you close your browser session

Saved menus: Retained until you delete your account, delete the specific menu, or downgrade to a plan with lower storage limits (e.g., Pro Host → Home Chef). In downgrade cases, excess menus remain viewable but cannot be edited or added beyond the new tier's limit.`,
      },
      {
        heading: "7. Your Rights",
        content: `Depending on your jurisdiction, you may have the right to:

• Access your personal data
• Correct inaccurate information
• Delete your account and associated data
• Object to processing
• Withdraw consent (where applicable)

To exercise these rights, contact info@eatae.xyz`,
      },
      {
        heading: "8. Security Measures",
        content: `We implement industry-standard security practices including:

• Encryption of data in transit (TLS 1.3)
• Regular security assessments
• Access controls limiting employee access to personal data
• Data minimization practices`,
      },
      {
        heading: "9. Children's Privacy",
        content: `The Service is not intended for users under 16 years of age. We do not knowingly collect personal information from children.`,
      },
      {
        heading: "10. International Data Transfers",
        content: `Your data may be processed in countries other than your residence. By using our Service, you consent to such transfers under appropriate safeguards.`,
      },
      {
        heading: "11. Policy Updates",
        content: `We will notify users of material changes via email or in-app notification. Continued use after changes constitutes acceptance.`,
      },
      {
        heading: "12. Contact Information",
        content: `Privacy inquiries: info@eatae.xyz
Data protection officer: info@eatae.xyz`,
      },
    ],
  },
  zh: {
    title: "隐私政策",
    lastUpdated: "2026年1月16日",
    sections: [
      {
        heading: "1. 我们收集的信息",
        content: `个人信息：
• 电子邮件地址（用于身份验证和等候名单通知）
• 姓名（可选，用于账户显示）
• 位置数据（浏览器地理位置用于菜单生成）

非个人信息：
• 设备信息（浏览器类型、操作系统）
• 使用数据（使用的功能、花费的时间）
• 生成的菜单内容（除非保存，否则不与身份关联）`,
      },
      {
        heading: "2. 我们如何使用您的信息",
        content: `• 根据您的位置和偏好生成个性化菜单
• 提供账户功能并保存您的菜单
• 通知您功能更新（如果您加入等候名单）
• 改进我们的 AI 模型和服务质量
• 确保遵守适用法律`,
      },
      {
        heading: "3. 位置数据处理",
        content: `• 我们仅在获得明确许可后才访问您浏览器的地理位置
• 位置数据在您的会话期间临时存储
• 我们不维护持久的位置历史记录
• 位置数据绝不会出售给第三方`,
      },
      {
        heading: "4. AI 生成内容",
        content: `• 菜单内容根据您的输入生成，但不被视为个人数据
• 保存的菜单仅在您选择保存时与您的账户关联
• 我们可能会匿名化和汇总菜单数据以改进我们的 AI 模型`,
      },
      {
        heading: "5. 数据共享",
        content: `我们仅在以下情况下共享您的信息：

• 法律要求（有效传票、法院命令）
• 与在严格保密协议下代表我们处理数据的受信任服务提供商（例如用于身份验证的 Google）
• 与业务转让（合并、收购）相关，并事先通知`,
      },
      {
        heading: "6. 数据保留",
        content: `账户信息：保留直到您请求删除

会话数据：30天不活动后自动删除

生成的菜单（未保存）：关闭浏览器会话时删除

已保存的菜单：保留直到您删除账户、删除特定菜单，或降级到存储限制较低的计划（例如，专业主厨 → 家庭厨师）。在降级情况下，超出的菜单仍可查看，但无法编辑或添加超出新层级限制的内容。`,
      },
      {
        heading: "7. 您的权利",
        content: `根据您所在的司法管辖区，您可能有权：

• 访问您的个人数据
• 更正不准确的信息
• 删除您的账户和相关数据
• 反对处理
• 撤回同意（如适用）

要行使这些权利，请联系 info@eatae.xyz`,
      },
      {
        heading: "8. 安全措施",
        content: `我们实施行业标准安全措施，包括：

• 传输中数据加密（TLS 1.3）
• 定期安全评估
• 限制员工访问个人数据的访问控制
• 数据最小化实践`,
      },
      {
        heading: "9. 儿童隐私",
        content: `本服务不适用于16岁以下的用户。我们不会故意收集儿童的个人信息。`,
      },
      {
        heading: "10. 国际数据传输",
        content: `您的数据可能在您居住国以外的国家/地区处理。使用我们的服务即表示您同意在适当保障下进行此类传输。`,
      },
      {
        heading: "11. 政策更新",
        content: `我们将通过电子邮件或应用内通知用户重大变更。变更后继续使用即表示接受。`,
      },
      {
        heading: "12. 联系信息",
        content: `隐私咨询：info@eatae.xyz
数据保护官：info@eatae.xyz`,
      },
    ],
  },
};

// Previous version content (January 9, 2026)
const privacyContent_2026_01_09 = {
  en: {
    title: "Privacy Policy",
    lastUpdated: "January 9, 2026",
    sections: [
      {
        heading: "1. Information We Collect",
        content: `Personal Information:
• Email address (for authentication and waitlist notifications)
• Name (optional, for account display)
• Location data (browser geolocation for menu generation)

Non-Personal Information:
• Device information (browser type, OS)
• Usage data (features used, time spent)`,
      },
      {
        heading: "2. How We Use Your Information",
        content: `• To generate personalized menus based on your location and preferences
• To provide account functionality and save your menus
• To notify you about feature updates (if you join the waitlist)
• To improve our AI models and service quality
• To ensure compliance with applicable laws`,
      },
      {
        heading: "3. Location Data Handling",
        content: `• We access your browser's geolocation only with explicit permission
• Location data is stored temporarily during your session
• We do not maintain persistent location histories
• Location data is never sold to third parties`,
      },
      {
        heading: "4. AI-Generated Content",
        content: `• Menu content is generated based on your inputs but is not considered personal data
• Saved menus are associated with your account only if you choose to save them
• We may anonymize and aggregate menu data to improve our AI models`,
      },
      {
        heading: "5. Data Sharing",
        content: `We only share your information when:

• Required by law (valid subpoena, court order)
• With trusted service providers who process data on our behalf under strict confidentiality agreements (e.g., Google for authentication)
• In connection with a business transfer (merger, acquisition) with prior notice`,
      },
      {
        heading: "6. Data Retention",
        content: `Account information: Retained until you request deletion`,
      },
      {
        heading: "7. Your Rights",
        content: `Depending on your jurisdiction, you may have the right to:

• Access your personal data
• Correct inaccurate information
• Delete your account and associated data
• Object to processing
• Withdraw consent (where applicable)

To exercise these rights, contact info@eatae.xyz`,
      },
      {
        heading: "8. Security Measures",
        content: `We implement industry-standard security practices including:

• Encryption of data in transit (TLS 1.3)
• Regular security assessments
• Access controls limiting employee access to personal data
• Data minimization practices`,
      },
      {
        heading: "9. Children's Privacy",
        content: `The Service is not intended for users under 16 years of age. We do not knowingly collect personal information from children.`,
      },
      {
        heading: "10. International Data Transfers",
        content: `Your data may be processed in countries other than your residence. By using our Service, you consent to such transfers under appropriate safeguards.`,
      },
      {
        heading: "11. Policy Updates",
        content: `We will notify users of material changes via email or in-app notification. Continued use after changes constitutes acceptance.`,
      },
      {
        heading: "12. Contact Information",
        content: `Privacy inquiries: info@eatae.xyz
Data protection officer: info@eatae.xyz`,
      },
    ],
  },
  zh: {
    title: "隐私政策",
    lastUpdated: "2026年1月9日",
    sections: [
      {
        heading: "1. 我们收集的信息",
        content: `个人信息：
• 电子邮件地址（用于身份验证和等候名单通知）
• 姓名（可选，用于账户显示）
• 位置数据（浏览器地理位置用于菜单生成）

非个人信息：
• 设备信息（浏览器类型、操作系统）
• 使用数据（使用的功能、花费的时间）`,
      },
      {
        heading: "2. 我们如何使用您的信息",
        content: `• 根据您的位置和偏好生成个性化菜单
• 提供账户功能并保存您的菜单
• 通知您功能更新（如果您加入等候名单）
• 改进我们的 AI 模型和服务质量
• 确保遵守适用法律`,
      },
      {
        heading: "3. 位置数据处理",
        content: `• 我们仅在获得明确许可后才访问您浏览器的地理位置
• 位置数据在您的会话期间临时存储
• 我们不维护持久的位置历史记录
• 位置数据绝不会出售给第三方`,
      },
      {
        heading: "4. AI 生成内容",
        content: `• 菜单内容根据您的输入生成，但不被视为个人数据
• 保存的菜单仅在您选择保存时与您的账户关联
• 我们可能会匿名化和汇总菜单数据以改进我们的 AI 模型`,
      },
      {
        heading: "5. 数据共享",
        content: `我们仅在以下情况下共享您的信息：

• 法律要求（有效传票、法院命令）
• 与在严格保密协议下代表我们处理数据的受信任服务提供商（例如用于身份验证的 Google）
• 与业务转让（合并、收购）相关，并事先通知`,
      },
      {
        heading: "6. 数据保留",
        content: `账户信息：保留直到您请求删除`,
      },
      {
        heading: "7. 您的权利",
        content: `根据您所在的司法管辖区，您可能有权：

• 访问您的个人数据
• 更正不准确的信息
• 删除您的账户和相关数据
• 反对处理
• 撤回同意（如适用）

要行使这些权利，请联系 info@eatae.xyz`,
      },
      {
        heading: "8. 安全措施",
        content: `我们实施行业标准安全措施，包括：

• 传输中数据加密（TLS 1.3）
• 定期安全评估
• 限制员工访问个人数据的访问控制
• 数据最小化实践`,
      },
      {
        heading: "9. 儿童隐私",
        content: `本服务不适用于16岁以下的用户。我们不会故意收集儿童的个人信息。`,
      },
      {
        heading: "10. 国际数据传输",
        content: `您的数据可能在您居住国以外的国家/地区处理。使用我们的服务即表示您同意在适当保障下进行此类传输。`,
      },
      {
        heading: "11. 政策更新",
        content: `我们将通过电子邮件或应用内通知用户重大变更。变更后继续使用即表示接受。`,
      },
      {
        heading: "12. 联系信息",
        content: `隐私咨询：info@eatae.xyz
数据保护官：info@eatae.xyz`,
      },
    ],
  },
};

// Version map for easy lookup
export const privacyContentByVersion: Record<string, typeof privacyContent_2026_02_12> = {
  "2026-02-12": privacyContent_2026_02_12,
  "2026-01-16": privacyContent_2026_01_16,
  "2026-01-09": privacyContent_2026_01_09,
};

// Default export is always the latest version
export const privacyContent = privacyContent_2026_02_12;
