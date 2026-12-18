const collections = {
  PRODUCTS: "products",
  products: {
    VARIANTS: "variants",
    CATEGORIES: "categories",
    GROUPS: "productGroups",
  },
  CLIENTS: "clients",
  QUOTES: "quotes",
  quotes: {
    ITEMS: "items",
    COMMENTS: "comments",
  },
  ORDERS: "orders",
  orders: {
    ITEMS: "items",
  },
  SALES: "sales",
  sales: {
    ITEMS: "items",
  },
  PURCHASES: "purchases",
  USERS: "users",
  EVENTS: "events",
  LOCATIONS: "locations",
  NOTES: "notes",
  DEVICES: "devices",
  BILLINGS: "billings",
  PROVIDER_ACCOUNTS: "providerAccounts",
  providerAccounts: {
    PAYMENTS: "payments",
  },
  AUDIT_LOG: "auditLog",
  ACCOUNTS: "accounts",
  ACCOUNT_MOVEMENTS: "accountMovements",
  OPERATIONAL_EXPENSES: "operationalExpenses",
  CREDIT_NOTES: "creditNotes",
  PAYMENT_ACCOUNT_DEFAULTS: "paymentAccountDefaults",
  WHATSAPP_CONVERSATIONS: "whatsappConversations",
  WHATSAPP_ORDERS: "whatsappOrders",
  BOT_INTENTS: "botIntents",
  BOT_SESSIONS: "botSessions",
  BOT_TURNS: "botTurns",
  BOT_STATS: "botStats",
  BOT_STOCK_ALERTS: "botStockAlerts",
  SETTINGS: "settings",
  PRICE_HISTORY: "priceHistory",
  /** Formulario "Contactanos" de la web (lo escribe BanderasMDP). */
  CONTACT_SUBMISSIONS: "contactSubmissions",
  // Cloud API (bandeja humana con coexistencia). Ver src/lib/whatsapp/*.
  WHATSAPP_INTEGRATION: "whatsappIntegration",
  WHATSAPP_CHANNELS: "whatsappChannels",
  WHATSAPP_CONTACTS: "whatsappContacts",
  /** Agenda del celular del negocio (coexistencia): doc id = wa_id, { name }. */
  WHATSAPP_PHONEBOOK: "whatsappPhonebook",
  WHATSAPP_MESSAGES: "whatsappMessages",
  WHATSAPP_TEMPLATES: "whatsappTemplates",
  WHATSAPP_TEMPLATE_SENDS: "whatsappTemplateSends",
  WHATSAPP_WEBHOOK_EVENTS: "whatsappWebhookEvents",
  /** Arbolito navideño de cada usuario: doc id = `${uid}_${temporada}`. */
  CHRISTMAS_TREES: "christmasTrees",
  // Reseñas del Perfil de empresa de Google. Ver src/lib/googleReviews/*.
  /** Conexión con Google (token cifrado). Solo el servidor; nunca público. */
  GOOGLE_INTEGRATION: "googleIntegration",
  /** Copia de las reseñas (doc id = reviewId de Google). La lee la web. */
  GOOGLE_REVIEWS: "googleReviews",
  /** Doc "main": promedio, total y link para dejar reseña. La lee la web. */
  GOOGLE_REVIEWS_SUMMARY: "googleReviewsSummary",
} as const;

export default collections;
