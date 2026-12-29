// Generated from openapi.yaml by `pnpm --filter @nextcupfree/mock-server generate`; do not edit.
export const routesSpec: unknown = {
 "info": {
  "version": "0.1.7"
 },
 "paths": {
  "/meta": {
   "get": {
    "operationId": "getMeta"
   }
  },
  "/guest/scan": {
   "post": {
    "operationId": "guestScan",
    "requestBody": {
     "required": true,
     "content": {
      "application/json": {}
     }
    }
   }
  },
  "/registers/{registerId}/scans": {
   "get": {
    "operationId": "listRegisterScans",
    "parameters": [
     {
      "name": "registerId",
      "in": "path",
      "required": true,
      "schema": {
       "type": "string"
      }
     },
     {
      "name": "since",
      "in": "query",
      "schema": {
       "type": "string"
      }
     }
    ]
   }
  },
  "/registers/{registerId}/events": {
   "get": {
    "operationId": "streamRegisterEvents",
    "parameters": [
     {
      "name": "registerId",
      "in": "path",
      "required": true,
      "schema": {
       "type": "string"
      }
     }
    ]
   }
  },
  "/commands/accrual.create": {
   "post": {
    "operationId": "accrualCreate",
    "requestBody": {
     "required": true,
     "content": {
      "application/json": {}
     }
    }
   }
  },
  "/_test/reset": {
   "post": {
    "operationId": "testReset",
    "x-test-only": true
   }
  },
  "/_test/businesses": {
   "post": {
    "operationId": "testCreateBusiness",
    "requestBody": {
     "required": true,
     "content": {
      "application/json": {}
     }
    },
    "x-test-only": true
   }
  },
  "/_test/staff-sessions": {
   "post": {
    "operationId": "testCreateStaffSession",
    "requestBody": {
     "required": true,
     "content": {
      "application/json": {}
     }
    },
    "x-test-only": true
   }
  },
  "/_test/clock": {
   "post": {
    "operationId": "testSetClock",
    "requestBody": {
     "required": true,
     "content": {
      "application/json": {}
     }
    },
    "x-test-only": true
   }
  },
  "/_test/plan-payments/{id}/settle": {
   "post": {
    "operationId": "testSettlePlanPayment",
    "parameters": [
     {
      "name": "id",
      "in": "path",
      "required": true,
      "schema": {
       "type": "string"
      }
     }
    ],
    "requestBody": {
     "required": true,
     "content": {
      "application/json": {}
     }
    },
    "x-test-only": true
   }
  },
  "/_test/social/authorize": {
   "post": {
    "operationId": "testSocialAuthorize",
    "requestBody": {
     "required": true,
     "content": {
      "application/json": {}
     }
    },
    "x-test-only": true
   }
  },
  "/entities/{kind}": {
   "get": {
    "operationId": "listEntities",
    "parameters": [
     {
      "name": "kind",
      "in": "path",
      "required": true,
      "schema": {
       "type": "string"
      }
     },
     {
      "name": "filter",
      "in": "query",
      "schema": {
       "type": "string"
      }
     },
     {
      "name": "cursor",
      "in": "query",
      "schema": {
       "type": "string"
      }
     },
     {
      "name": "limit",
      "in": "query",
      "schema": {
       "type": "integer"
      }
     }
    ]
   },
   "post": {
    "operationId": "createEntity",
    "parameters": [
     {
      "name": "kind",
      "in": "path",
      "required": true,
      "schema": {
       "type": "string"
      }
     }
    ],
    "requestBody": {
     "required": true,
     "content": {
      "application/json": {}
     }
    }
   }
  },
  "/entities/{kind}/{id}": {
   "get": {
    "operationId": "getEntity",
    "parameters": [
     {
      "name": "kind",
      "in": "path",
      "required": true,
      "schema": {
       "type": "string"
      }
     },
     {
      "name": "id",
      "in": "path",
      "required": true,
      "schema": {
       "type": "string"
      }
     }
    ]
   },
   "patch": {
    "operationId": "updateEntity",
    "parameters": [
     {
      "name": "kind",
      "in": "path",
      "required": true,
      "schema": {
       "type": "string"
      }
     },
     {
      "name": "id",
      "in": "path",
      "required": true,
      "schema": {
       "type": "string"
      }
     }
    ],
    "requestBody": {
     "required": true,
     "content": {
      "application/json": {}
     }
    }
   },
   "delete": {
    "operationId": "deleteEntity",
    "parameters": [
     {
      "name": "kind",
      "in": "path",
      "required": true,
      "schema": {
       "type": "string"
      }
     },
     {
      "name": "id",
      "in": "path",
      "required": true,
      "schema": {
       "type": "string"
      }
     }
    ]
   }
  },
  "/entities/{kind}/{id}/attrs": {
   "patch": {
    "operationId": "patchEntityAttrs",
    "parameters": [
     {
      "name": "kind",
      "in": "path",
      "required": true,
      "schema": {
       "type": "string"
      }
     },
     {
      "name": "id",
      "in": "path",
      "required": true,
      "schema": {
       "type": "string"
      }
     }
    ],
    "requestBody": {
     "required": true,
     "content": {
      "application/json": {}
     }
    }
   }
  },
  "/entity-schemas/{kind}": {
   "get": {
    "operationId": "getEntitySchema",
    "parameters": [
     {
      "name": "kind",
      "in": "path",
      "required": true,
      "schema": {
       "type": "string"
      }
     }
    ]
   },
   "put": {
    "operationId": "putEntitySchema",
    "parameters": [
     {
      "name": "kind",
      "in": "path",
      "required": true,
      "schema": {
       "type": "string"
      }
     }
    ],
    "requestBody": {
     "required": true,
     "content": {
      "application/json": {}
     }
    }
   },
   "delete": {
    "operationId": "deleteEntitySchema",
    "parameters": [
     {
      "name": "kind",
      "in": "path",
      "required": true,
      "schema": {
       "type": "string"
      }
     }
    ]
   }
  },
  "/auth/sign-up": {
   "post": {
    "operationId": "authSignUp",
    "requestBody": {
     "required": true,
     "content": {
      "application/json": {}
     }
    }
   }
  },
  "/auth/email-link": {
   "post": {
    "operationId": "authEmailLink",
    "requestBody": {
     "required": true,
     "content": {
      "application/json": {}
     }
    }
   }
  },
  "/auth/email-link/verify": {
   "post": {
    "operationId": "authEmailLinkVerify",
    "requestBody": {
     "required": true,
     "content": {
      "application/json": {}
     }
    }
   }
  },
  "/auth/passkey/register/options": {
   "post": {
    "operationId": "authPasskeyRegisterOptions",
    "x-read-only": true
   }
  },
  "/auth/passkey/register/verify": {
   "post": {
    "operationId": "authPasskeyRegisterVerify",
    "requestBody": {
     "required": true,
     "content": {
      "application/json": {}
     }
    }
   }
  },
  "/auth/passkey/login/options": {
   "post": {
    "operationId": "authPasskeyLoginOptions",
    "x-read-only": true
   }
  },
  "/auth/passkey/login/verify": {
   "post": {
    "operationId": "authPasskeyLoginVerify",
    "requestBody": {
     "required": true,
     "content": {
      "application/json": {}
     }
    }
   }
  },
  "/auth/invite/accept": {
   "post": {
    "operationId": "authInviteAccept",
    "requestBody": {
     "required": true,
     "content": {
      "application/json": {}
     }
    }
   }
  },
  "/auth/logout": {
   "post": {
    "operationId": "authLogout"
   }
  },
  "/auth/session": {
   "get": {
    "operationId": "getSession"
   }
  },
  "/auth/social/{provider}/start": {
   "post": {
    "operationId": "authSocialStart",
    "parameters": [
     {
      "name": "provider",
      "in": "path",
      "required": true,
      "schema": {
       "type": "string"
      }
     }
    ],
    "requestBody": {
     "required": true,
     "content": {
      "application/json": {}
     }
    },
    "x-read-only": true
   }
  },
  "/social/{provider}/return/{app}": {
   "get": {
    "operationId": "socialReturnGet",
    "parameters": [
     {
      "name": "provider",
      "in": "path",
      "required": true,
      "schema": {
       "type": "string"
      }
     },
     {
      "name": "app",
      "in": "path",
      "required": true,
      "schema": {
       "type": "string"
      }
     },
     {
      "name": "state",
      "in": "query",
      "schema": {
       "type": "string"
      }
     },
     {
      "name": "code",
      "in": "query",
      "schema": {
       "type": "string"
      }
     },
     {
      "name": "error",
      "in": "query",
      "schema": {
       "type": "string"
      }
     }
    ]
   },
   "post": {
    "operationId": "socialReturn",
    "parameters": [
     {
      "name": "provider",
      "in": "path",
      "required": true,
      "schema": {
       "type": "string"
      }
     },
     {
      "name": "app",
      "in": "path",
      "required": true,
      "schema": {
       "type": "string"
      }
     }
    ],
    "requestBody": {
     "required": true,
     "content": {
      "application/x-www-form-urlencoded": {}
     }
    },
    "x-read-only": true
   }
  },
  "/auth/social/complete": {
   "post": {
    "operationId": "authSocialComplete",
    "requestBody": {
     "required": true,
     "content": {
      "application/json": {}
     }
    }
   }
  },
  "/auth/social": {
   "get": {
    "operationId": "getStaffSocial"
   }
  },
  "/auth/social/{provider}": {
   "delete": {
    "operationId": "authSocialUnlink",
    "parameters": [
     {
      "name": "provider",
      "in": "path",
      "required": true,
      "schema": {
       "type": "string"
      }
     }
    ]
   }
  },
  "/registers/{registerId}/lookup": {
   "post": {
    "operationId": "lookupCustomer",
    "parameters": [
     {
      "name": "registerId",
      "in": "path",
      "required": true,
      "schema": {
       "type": "string"
      }
     }
    ],
    "requestBody": {
     "required": true,
     "content": {
      "application/json": {}
     }
    }
   }
  },
  "/commands/redemption.request": {
   "post": {
    "operationId": "redemptionRequest",
    "requestBody": {
     "required": true,
     "content": {
      "application/json": {}
     }
    }
   }
  },
  "/commands/redemption.resend": {
   "post": {
    "operationId": "redemptionResend",
    "requestBody": {
     "required": true,
     "content": {
      "application/json": {}
     }
    }
   }
  },
  "/commands/redemption.cancel": {
   "post": {
    "operationId": "redemptionCancel",
    "requestBody": {
     "required": true,
     "content": {
      "application/json": {}
     }
    }
   }
  },
  "/commands/operation.adjust": {
   "post": {
    "operationId": "operationAdjust",
    "requestBody": {
     "required": true,
     "content": {
      "application/json": {}
     }
    }
   }
  },
  "/commands/staff.invite": {
   "post": {
    "operationId": "staffInvite",
    "requestBody": {
     "required": true,
     "content": {
      "application/json": {}
     }
    }
   }
  },
  "/commands/trial.start": {
   "post": {
    "operationId": "startTrial"
   }
  },
  "/commands/planPayment.create": {
   "post": {
    "operationId": "createPlanPayment",
    "requestBody": {
     "required": true,
     "content": {
      "application/json": {}
     }
    }
   }
  },
  "/commands/broadcast.send": {
   "post": {
    "operationId": "broadcastSend",
    "requestBody": {
     "required": true,
     "content": {
      "application/json": {}
     }
    }
   }
  },
  "/commands/cardImport.create": {
   "post": {
    "operationId": "cardImportCreate",
    "requestBody": {
     "required": true,
     "content": {
      "application/json": {}
     }
    }
   }
  },
  "/commands/cardImport.link": {
   "post": {
    "operationId": "cardImportLink",
    "requestBody": {
     "required": true,
     "content": {
      "application/json": {}
     }
    }
   }
  },
  "/commands/codeBatch.create": {
   "post": {
    "operationId": "codeBatchCreate",
    "requestBody": {
     "required": true,
     "content": {
      "application/json": {}
     }
    }
   }
  },
  "/commands/codeBatch.cancel": {
   "post": {
    "operationId": "codeBatchCancel",
    "requestBody": {
     "required": true,
     "content": {
      "application/json": {}
     }
    }
   }
  },
  "/commands/pack.sell": {
   "post": {
    "operationId": "packSell",
    "requestBody": {
     "required": true,
     "content": {
      "application/json": {}
     }
    }
   }
  },
  "/commands/pack.use": {
   "post": {
    "operationId": "packUse",
    "requestBody": {
     "required": true,
     "content": {
      "application/json": {}
     }
    }
   }
  },
  "/commands/pack.undo": {
   "post": {
    "operationId": "packUndo",
    "requestBody": {
     "required": true,
     "content": {
      "application/json": {}
     }
    }
   }
  },
  "/commands/pack.refund": {
   "post": {
    "operationId": "packRefund",
    "requestBody": {
     "required": true,
     "content": {
      "application/json": {}
     }
    }
   }
  },
  "/commands/partnerInvite.create": {
   "post": {
    "operationId": "createPartnerInvite"
   }
  },
  "/commands/partnerInvite.accept": {
   "post": {
    "operationId": "acceptPartnerInvite",
    "requestBody": {
     "required": true,
     "content": {
      "application/json": {}
     }
    }
   }
  },
  "/partner-invites/{token}": {
   "get": {
    "operationId": "getPartnerInvite",
    "parameters": [
     {
      "name": "token",
      "in": "path",
      "required": true,
      "schema": {
       "type": "string"
      }
     }
    ]
   }
  },
  "/weekly-email/unsubscribe": {
   "post": {
    "operationId": "unsubscribeWeeklyEmail",
    "parameters": [
     {
      "name": "token",
      "in": "query",
      "required": true,
      "schema": {
       "type": "string"
      }
     }
    ]
   }
  },
  "/guest/cards": {
   "get": {
    "operationId": "listGuestCards"
   }
  },
  "/guest/events": {
   "get": {
    "operationId": "streamGuestEvents"
   }
  },
  "/guest/push-subscriptions": {
   "post": {
    "operationId": "createPushSubscription",
    "requestBody": {
     "required": true,
     "content": {
      "application/json": {}
     }
    }
   }
  },
  "/guest/consents/{businessId}": {
   "delete": {
    "operationId": "deleteMarketingConsent",
    "parameters": [
     {
      "name": "businessId",
      "in": "path",
      "required": true,
      "schema": {
       "type": "string"
      }
     }
    ]
   }
  },
  "/guest/install-links": {
   "post": {
    "operationId": "createInstallLink",
    "requestBody": {
     "content": {
      "application/json": {}
     }
    }
   }
  },
  "/manifest/{token}": {
   "get": {
    "operationId": "getInstallManifest",
    "parameters": [
     {
      "name": "token",
      "in": "path",
      "required": true,
      "schema": {
       "type": "string"
      }
     }
    ]
   }
  },
  "/guest/claim-install": {
   "post": {
    "operationId": "claimInstall",
    "requestBody": {
     "required": true,
     "content": {
      "application/json": {}
     }
    }
   }
  },
  "/guest/card-imports/claim": {
   "post": {
    "operationId": "claimCardImport",
    "requestBody": {
     "required": true,
     "content": {
      "application/json": {}
     }
    }
   }
  },
  "/guest/bag-codes/use": {
   "post": {
    "operationId": "useBagCode",
    "requestBody": {
     "required": true,
     "content": {
      "application/json": {}
     }
    }
   }
  },
  "/guest/redemptions/{redemptionId}/confirm": {
   "post": {
    "operationId": "confirmRedemption",
    "parameters": [
     {
      "name": "redemptionId",
      "in": "path",
      "required": true,
      "schema": {
       "type": "string"
      }
     }
    ],
    "requestBody": {
     "required": true,
     "content": {
      "application/json": {}
     }
    }
   }
  },
  "/guest/code": {
   "get": {
    "operationId": "getGuestCode"
   }
  },
  "/guest/customers/{customerId}/attrs": {
   "patch": {
    "operationId": "patchGuestCustomerAttrs",
    "parameters": [
     {
      "name": "customerId",
      "in": "path",
      "required": true,
      "schema": {
       "type": "string"
      }
     }
    ],
    "requestBody": {
     "required": true,
     "content": {
      "application/json": {}
     }
    }
   }
  },
  "/guest/customers/{customerId}/referral-link": {
   "post": {
    "operationId": "createReferralLink",
    "parameters": [
     {
      "name": "customerId",
      "in": "path",
      "required": true,
      "schema": {
       "type": "string"
      }
     }
    ]
   }
  },
  "/guest/customers/{customerId}/wallet-passes": {
   "post": {
    "operationId": "createWalletPass",
    "parameters": [
     {
      "name": "customerId",
      "in": "path",
      "required": true,
      "schema": {
       "type": "string"
      }
     }
    ],
    "requestBody": {
     "required": true,
     "content": {
      "application/json": {}
     }
    }
   }
  },
  "/guest/referrals/accept": {
   "post": {
    "operationId": "acceptReferral",
    "requestBody": {
     "required": true,
     "content": {
      "application/json": {}
     }
    }
   }
  },
  "/guest/partner-offers/{partnerId}/join": {
   "post": {
    "operationId": "joinPartner",
    "parameters": [
     {
      "name": "partnerId",
      "in": "path",
      "required": true,
      "schema": {
       "type": "string"
      }
     }
    ],
    "requestBody": {
     "required": true,
     "content": {
      "application/json": {}
     }
    }
   }
  },
  "/guest/customers/{customerId}/feedback": {
   "post": {
    "operationId": "createFeedback",
    "parameters": [
     {
      "name": "customerId",
      "in": "path",
      "required": true,
      "schema": {
       "type": "string"
      }
     }
    ],
    "requestBody": {
     "required": true,
     "content": {
      "application/json": {}
     }
    }
   }
  },
  "/guest/customers/{customerId}/pack-entries": {
   "get": {
    "operationId": "listGuestPackEntries",
    "parameters": [
     {
      "name": "customerId",
      "in": "path",
      "required": true,
      "schema": {
       "type": "string"
      }
     }
    ]
   }
  },
  "/guest/customers/{customerId}/survey-responses": {
   "post": {
    "operationId": "createSurveyResponse",
    "parameters": [
     {
      "name": "customerId",
      "in": "path",
      "required": true,
      "schema": {
       "type": "string"
      }
     }
    ],
    "requestBody": {
     "required": true,
     "content": {
      "application/json": {}
     }
    }
   }
  },
  "/guest/customers/{customerId}/birthday": {
   "put": {
    "operationId": "setBirthday",
    "parameters": [
     {
      "name": "customerId",
      "in": "path",
      "required": true,
      "schema": {
       "type": "string"
      }
     }
    ],
    "requestBody": {
     "required": true,
     "content": {
      "application/json": {}
     }
    }
   },
   "delete": {
    "operationId": "deleteBirthday",
    "parameters": [
     {
      "name": "customerId",
      "in": "path",
      "required": true,
      "schema": {
       "type": "string"
      }
     }
    ]
   }
  },
  "/guest/recovery": {
   "get": {
    "operationId": "getGuestRecovery"
   }
  },
  "/guest/recovery/passkey/register/options": {
   "post": {
    "operationId": "guestPasskeyRegisterOptions",
    "x-read-only": true
   }
  },
  "/guest/recovery/passkey/register/verify": {
   "post": {
    "operationId": "guestPasskeyRegisterVerify",
    "requestBody": {
     "required": true,
     "content": {
      "application/json": {}
     }
    }
   }
  },
  "/guest/recovery/passkey/login/options": {
   "post": {
    "operationId": "guestPasskeyLoginOptions",
    "x-read-only": true
   }
  },
  "/guest/recovery/passkey/login/verify": {
   "post": {
    "operationId": "guestPasskeyLoginVerify",
    "requestBody": {
     "required": true,
     "content": {
      "application/json": {}
     }
    }
   }
  },
  "/guest/recovery/email": {
   "post": {
    "operationId": "guestRecoveryEmailRequest",
    "requestBody": {
     "required": true,
     "content": {
      "application/json": {}
     }
    }
   }
  },
  "/guest/recovery/email/verify": {
   "post": {
    "operationId": "guestRecoveryEmailVerify",
    "requestBody": {
     "required": true,
     "content": {
      "application/json": {}
     }
    }
   }
  },
  "/guest/recovery/social/{provider}/start": {
   "post": {
    "operationId": "guestSocialStart",
    "parameters": [
     {
      "name": "provider",
      "in": "path",
      "required": true,
      "schema": {
       "type": "string"
      }
     }
    ],
    "requestBody": {
     "content": {
      "application/json": {}
     }
    },
    "x-read-only": true
   }
  },
  "/guest/recovery/social/complete": {
   "post": {
    "operationId": "guestSocialComplete",
    "requestBody": {
     "required": true,
     "content": {
      "application/json": {}
     }
    }
   }
  },
  "/guest/recovery/social/{provider}": {
   "delete": {
    "operationId": "guestSocialUnlink",
    "parameters": [
     {
      "name": "provider",
      "in": "path",
      "required": true,
      "schema": {
       "type": "string"
      }
     }
    ]
   }
  },
  "/guest": {
   "delete": {
    "operationId": "deleteGuest"
   }
  },
  "/surveys/{surveyId}/results": {
   "get": {
    "operationId": "getSurveyResults",
    "parameters": [
     {
      "name": "surveyId",
      "in": "path",
      "required": true,
      "schema": {
       "type": "string"
      }
     }
    ]
   }
  },
  "/query": {
   "post": {
    "operationId": "runQuery",
    "requestBody": {
     "required": true,
     "content": {
      "application/json": {}
     }
    },
    "x-read-only": true
   }
  },
  "/export": {
   "post": {
    "operationId": "runExport",
    "requestBody": {
     "required": true,
     "content": {
      "application/json": {}
     }
    },
    "x-read-only": true
   }
  },
  "/images": {
   "post": {
    "operationId": "uploadImage",
    "requestBody": {
     "required": true,
     "content": {
      "image/png": {},
      "image/jpeg": {},
      "image/webp": {}
     }
    }
   }
  },
  "/images/{imageId}": {
   "get": {
    "operationId": "getImage",
    "parameters": [
     {
      "name": "imageId",
      "in": "path",
      "required": true,
      "schema": {
       "type": "string"
      }
     }
    ]
   }
  },
  "/wallet/apple/download/{token}": {
   "get": {
    "operationId": "downloadApplePass",
    "parameters": [
     {
      "name": "token",
      "in": "path",
      "required": true,
      "schema": {
       "type": "string"
      }
     }
    ]
   }
  },
  "/wallet/apple/v1/devices/{deviceLibraryIdentifier}/registrations/{passTypeIdentifier}/{serialNumber}": {
   "post": {
    "operationId": "registerApplePassDevice",
    "parameters": [
     {
      "name": "deviceLibraryIdentifier",
      "in": "path",
      "required": true,
      "schema": {
       "type": "string"
      }
     },
     {
      "name": "passTypeIdentifier",
      "in": "path",
      "required": true,
      "schema": {
       "type": "string"
      }
     },
     {
      "name": "serialNumber",
      "in": "path",
      "required": true,
      "schema": {
       "type": "string"
      }
     }
    ],
    "requestBody": {
     "required": true,
     "content": {
      "application/json": {}
     }
    }
   },
   "delete": {
    "operationId": "unregisterApplePassDevice",
    "parameters": [
     {
      "name": "deviceLibraryIdentifier",
      "in": "path",
      "required": true,
      "schema": {
       "type": "string"
      }
     },
     {
      "name": "passTypeIdentifier",
      "in": "path",
      "required": true,
      "schema": {
       "type": "string"
      }
     },
     {
      "name": "serialNumber",
      "in": "path",
      "required": true,
      "schema": {
       "type": "string"
      }
     }
    ]
   }
  },
  "/wallet/apple/v1/devices/{deviceLibraryIdentifier}/registrations/{passTypeIdentifier}": {
   "get": {
    "operationId": "listApplePassSerials",
    "parameters": [
     {
      "name": "deviceLibraryIdentifier",
      "in": "path",
      "required": true,
      "schema": {
       "type": "string"
      }
     },
     {
      "name": "passTypeIdentifier",
      "in": "path",
      "required": true,
      "schema": {
       "type": "string"
      }
     },
     {
      "name": "passesUpdatedSince",
      "in": "query",
      "schema": {
       "type": "string"
      }
     }
    ]
   }
  },
  "/wallet/apple/v1/passes/{passTypeIdentifier}/{serialNumber}": {
   "get": {
    "operationId": "getApplePass",
    "parameters": [
     {
      "name": "passTypeIdentifier",
      "in": "path",
      "required": true,
      "schema": {
       "type": "string"
      }
     },
     {
      "name": "serialNumber",
      "in": "path",
      "required": true,
      "schema": {
       "type": "string"
      }
     }
    ]
   }
  },
  "/wallet/apple/v1/log": {
   "post": {
    "operationId": "logApplePass",
    "requestBody": {
     "required": true,
     "content": {
      "application/json": {}
     }
    },
    "x-read-only": true
   }
  },
  "/_test/notifications": {
   "get": {
    "operationId": "testListNotifications",
    "parameters": [
     {
      "name": "customerId",
      "in": "query",
      "schema": {
       "type": "string"
      }
     }
    ],
    "x-test-only": true
   }
  },
  "/_test/emails": {
   "get": {
    "operationId": "testListEmails",
    "parameters": [
     {
      "name": "to",
      "in": "query",
      "schema": {
       "type": "string"
      }
     }
    ],
    "x-test-only": true
   }
  },
  "/_test/wallet-updates": {
   "get": {
    "operationId": "testListWalletUpdates",
    "parameters": [
     {
      "name": "customerId",
      "in": "query",
      "schema": {
       "type": "string"
      }
     }
    ],
    "x-test-only": true
   }
  }
 },
 "components": {
  "parameters": {},
  "schemas": {}
 }
};
