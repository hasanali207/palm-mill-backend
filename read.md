# Gilbrice Logistics API – Postman Collection Guide

Base URL:

`{{baseUrl}}/api/v1`

> Replace `{{baseUrl}}` with your backend URL, for example `http://localhost:5000`.

## Authentication

All protected APIs should send:

```http
Authorization: Bearer {{accessToken}}
Content-Type: application/json
```

Use a Postman environment with:

```text
baseUrl
accessToken
partnerId
customerId
shipmentId
packageId
packageCode
manifestId
```

---

# 1. Partner APIs

## POST `/partners`

Create a partner.

### Body

```json
{
  "companyName": "ABC Express",
  "slug": "abc-express",
  "logoUrl": "https://example.com/logo.png",
  "email": "admin@abcexpress.com",
  "phone": "01711111111",
  "address": "Dhaka, Bangladesh",
  "trackingPrefix": "ABC",
  "creditLimit": 500000
}
```

## GET `/partners`

Get all partners.

## GET `/partners/:id`

Get a single partner.

Example:

```text
GET {{baseUrl}}/api/v1/partners/{{partnerId}}
```

## PATCH `/partners/:id`

Update partner.

### Body

```json
{
  "companyName": "ABC Express Ltd.",
  "phone": "01722222222",
  "address": "Dhaka, Bangladesh",
  "isActive": true,
  "creditLimit": 750000
}
```

---

# 2. Partner Employee APIs

## POST `/partner-employees`

Create partner employee.

### Body

```json
{
  "partnerId": "{{partnerId}}",
  "fullName": "Warehouse Employee",
  "email": "warehouse@abcexpress.com",
  "phone": "01733333333",
  "password": "Password@123",
  "role": "WAREHOUSE_EMPLOYEE"
}
```

## GET `/partner-employees`

Get employees.

## GET `/partner-employees/:id`

Get employee by ID.

## PATCH `/partner-employees/:id`

Update employee.

### Body

```json
{
  "fullName": "Warehouse Manager",
  "phone": "01744444444",
  "role": "MANAGER",
  "status": "ACTIVE"
}
```

---

# 3. Customer APIs

## POST `/customers`

Create customer.

### Body

```json
{
  "partnerId": "{{partnerId}}",
  "fullName": "John Doe",
  "phone": "01755555555",
  "whatsapp": "01755555555",
  "email": "john@example.com",
  "address": "123 Main Road, Dhaka"
}
```

## GET `/customers`

Get customers.

## GET `/customers/:id`

Get customer.

## PATCH `/customers/:id`

Update customer.

### Body

```json
{
  "fullName": "John Doe Updated",
  "phone": "01766666666",
  "whatsapp": "01766666666",
  "address": "New Address, Dhaka",
  "isActive": true
}
```

---

# 4. Partner Rate APIs

## POST `/partner-rates`

Create wholesale rate.

### Body

```json
{
  "partnerId": "{{partnerId}}",
  "mode": "AIR",
  "destination": "UK",
  "ratePerKg": 850,
  "minChargeableKg": 1,
  "effectiveFrom": "2026-08-11T00:00:00.000Z",
  "isActive": true
}
```

## GET `/partner-rates`

Get rates.

## GET `/partner-rates/:id`

Get rate by ID.

## PATCH `/partner-rates/:id`

Update rate.

### Body

```json
{
  "ratePerKg": 900,
  "minChargeableKg": 1,
  "isActive": true
}
```

---

# 5. Shipment APIs

## POST `/shipments`

Create shipment.

### Body

```json
{
  "partnerId": "{{partnerId}}",
  "customerId": "{{customerId}}",
  "mode": "AIR",
  "origin": "Dhaka",
  "destination": "London",
  "actualWeightKg": 10.5,
  "volumetricWeightKg": 12,
  "retailRatePerKg": 1200,
  "discount": 500,
  "additionalFees": 200
}
```

### Expected important result

```json
{
  "trackingNumber": "ABC-260811-00001",
  "status": "BOOKED"
}
```

Save these values in Postman:

```text
shipmentId = response.id
```

---

## GET `/shipments`

Get shipments for the authenticated partner.

## GET `/shipments/:id`

Get a single shipment.

Example:

```text
GET {{baseUrl}}/api/v1/shipments/{{shipmentId}}
```

## PATCH `/shipments/:id`

Update shipment.

### Body

```json
{
  "origin": "Dhaka",
  "destination": "London",
  "actualWeightKg": 11,
  "volumetricWeightKg": 12.5,
  "retailRatePerKg": 1250,
  "discount": 300,
  "additionalFees": 250
}
```

---

## PATCH `/shipments/:id/status`

Change shipment status.

### BOOKED → RECEIVED

```json
{
  "status": "RECEIVED",
  "note": "Shipment received at warehouse",
  "location": "Dhaka Warehouse"
}
```

### RECEIVED → WEIGHED

```json
{
  "status": "WEIGHED",
  "note": "Shipment weight verified",
  "location": "Dhaka Warehouse"
}
```

### WEIGHED → MANIFESTED

```json
{
  "status": "MANIFESTED",
  "note": "Added to export manifest",
  "location": "Dhaka Warehouse"
}
```

### MANIFESTED → LOADED

```json
{
  "status": "LOADED",
  "note": "Loaded for departure",
  "location": "Dhaka Warehouse"
}
```

### LOADED → DEPARTED

```json
{
  "status": "DEPARTED",
  "note": "Flight departed",
  "location": "Dhaka Airport"
}
```

### DEPARTED → ARRIVED

```json
{
  "status": "ARRIVED",
  "note": "Shipment arrived",
  "location": "London"
}
```

### ARRIVED → READY_FOR_PICKUP

```json
{
  "status": "READY_FOR_PICKUP",
  "note": "Ready for customer pickup",
  "location": "London Warehouse"
}
```

### READY_FOR_PICKUP → DELIVERED

```json
{
  "status": "DELIVERED",
  "note": "Delivered to customer",
  "location": "London"
}
```

### Cancel

Cancellation is allowed only from statuses configured in the shipment transition service.

```json
{
  "status": "CANCELLED",
  "note": "Customer cancelled shipment",
  "location": "Dhaka"
}
```

---

# 6. Package APIs

A shipment can contain multiple packages.

Example:

```text
ABC-260811-00001-P1
ABC-260811-00001-P2
ABC-260811-00001-P3
```

## POST `/packages`

Create package.

### Body

```json
{
  "shipmentId": "{{shipmentId}}",
  "description": "Electronics",
  "weightKg": 5.5,
  "lengthCm": 40,
  "widthCm": 30,
  "heightCm": 25
}
```

## GET `/packages`

Get packages.

## GET `/packages/:id`

Get package.

## PATCH `/packages/:id`

Update package.

### Body

```json
{
  "description": "Electronics - Updated",
  "weightKg": 5.8,
  "lengthCm": 42,
  "widthCm": 30,
  "heightCm": 25
}
```

---

# 7. Package Scan APIs

These are the package QR/barcode scanning APIs.

## POST `/package-scan`

Scan a package and change its status.

### Body

```json
{
  "packageCode": "{{packageCode}}",
  "status": "RECEIVED",
  "location": "Dhaka Warehouse",
  "notes": "Package received from customer"
}
```

For a Gilbrice staff user, if the API is designed to receive partner scope explicitly:

```json
{
  "packageCode": "{{packageCode}}",
  "status": "RECEIVED",
  "location": "Dhaka Warehouse",
  "notes": "Package received from customer",
  "partnerId": "{{partnerId}}"
}
```

### Next scan example

```json
{
  "packageCode": "{{packageCode}}",
  "status": "WEIGHED",
  "location": "Dhaka Warehouse",
  "notes": "Weight verified"
}
```

### Response concept

```json
{
  "package": {
    "id": "PACKAGE_UUID",
    "packageCode": "ABC-260811-00001-P1",
    "status": "RECEIVED",
    "shipment": {
      "id": "SHIPMENT_UUID",
      "trackingNumber": "ABC-260811-00001",
      "status": "BOOKED",
      "origin": "Dhaka",
      "destination": "London"
    }
  },
  "scanEvent": {
    "id": "SCAN_EVENT_UUID",
    "status": "RECEIVED",
    "location": "Dhaka Warehouse",
    "notes": "Package received from customer"
  }
}
```

> Important: package status and shipment status are separate fields in the current Prisma schema. Scanning a package should not automatically be assumed to change the shipment status unless that logic is explicitly added to the service.

---

## GET `/package-scan/code/:packageCode`

Find package using QR/barcode package code.

Example:

```text
GET {{baseUrl}}/api/v1/package-scan/code/{{packageCode}}
```

Example:

```text
GET {{baseUrl}}/api/v1/package-scan/code/ABC-260811-00001-P1
```

Returns package, shipment, customer and scan history.

---

## GET `/package-scan/:packageId/history`

Get all scan events for a package.

Example:

```text
GET {{baseUrl}}/api/v1/package-scan/{{packageId}}/history
```

Expected information:

```json
{
  "package": {
    "id": "PACKAGE_UUID",
    "packageCode": "ABC-260811-00001-P1",
    "status": "WEIGHED",
    "shipment": {
      "id": "SHIPMENT_UUID",
      "trackingNumber": "ABC-260811-00001"
    }
  },
  "scanEvents": [
    {
      "status": "WEIGHED",
      "location": "Dhaka Warehouse",
      "notes": "Weight verified"
    },
    {
      "status": "RECEIVED",
      "location": "Dhaka Warehouse",
      "notes": "Package received"
    }
  ]
}
```

---

## GET `/package-scan/shipment/:shipmentId`

Get all packages belonging to a shipment.

Example:

```text
GET {{baseUrl}}/api/v1/package-scan/shipment/{{shipmentId}}
```

Recommended response structure:

```json
{
  "shipment": {
    "id": "SHIPMENT_UUID",
    "trackingNumber": "ABC-260811-00001",
    "status": "RECEIVED"
  },
  "packages": [
    {
      "id": "PACKAGE_1",
      "packageCode": "ABC-260811-00001-P1",
      "status": "RECEIVED",
      "weightKg": 5.5
    },
    {
      "id": "PACKAGE_2",
      "packageCode": "ABC-260811-00001-P2",
      "status": "RECEIVED",
      "weightKg": 4.5
    }
  ]
}
```

---

## GET `/package-scan/shipment/:shipmentId/summary`

Get package scan/status summary for a shipment.

Example:

```text
GET {{baseUrl}}/api/v1/package-scan/shipment/{{shipmentId}}/summary
```

Recommended response structure:

```json
{
  "shipmentId": "SHIPMENT_UUID",
  "trackingNumber": "ABC-260811-00001",
  "totalPackages": 3,
  "statusSummary": {
    "BOOKED": 0,
    "RECEIVED": 2,
    "WEIGHED": 1,
    "MANIFESTED": 0,
    "LOADED": 0,
    "DEPARTED": 0,
    "ARRIVED": 0,
    "READY_FOR_PICKUP": 0,
    "DELIVERED": 0,
    "CANCELLED": 0
  },
  "allPackagesDelivered": false,
  "allPackagesCancelled": false
}
```

---

# 8. Payment APIs

## POST `/payments`

Record customer payment.

### Body

```json
{
  "shipmentId": "{{shipmentId}}",
  "amount": 5000,
  "method": "CASH",
  "transactionRef": "CASH-001"
}
```

For bank transfer:

```json
{
  "shipmentId": "{{shipmentId}}",
  "amount": 5000,
  "method": "BANK_TRANSFER",
  "transactionRef": "TXN-20260811-001"
}
```

For mobile banking:

```json
{
  "shipmentId": "{{shipmentId}}",
  "amount": 5000,
  "method": "MOBILE_BANKING",
  "transactionRef": "BKASH-TRX-123456"
}
```

## GET `/payments`

Get payments.

## GET `/payments/:id`

Get payment.

## PATCH `/payments/:id/void`

Void a payment.

### Body

```json
{
  "voidReason": "Duplicate payment entry"
}
```

---

# 9. Master Manifest APIs

## POST `/manifests`

Create manifest.

### Body

```json
{
  "mode": "AIR",
  "origin": "Dhaka",
  "destination": "London"
}
```

## GET `/manifests`

Get manifests.

## GET `/manifests/:id`

Get manifest details.

## POST `/manifests/:id/packages`

Add package to manifest.

### Body

```json
{
  "packageId": "{{packageId}}"
}
```

## DELETE `/manifests/:id/packages/:packageId`

Remove package from manifest.

## PATCH `/manifests/:id/finalize`

Finalize manifest.

### Body

```json
{
  "departureDate": "2026-08-15T10:00:00.000Z"
}
```

## PATCH `/manifests/:id/depart`

Mark manifest as departed.

### Body

```json
{
  "departureDate": "2026-08-15T10:00:00.000Z"
}
```

## PATCH `/manifests/:id/arrive`

Mark manifest as arrived.

### Body

```json
{
  "arrivalDate": "2026-08-17T15:00:00.000Z"
}
```

---

# 10. Partner Ledger APIs

## GET `/partner-ledger`

Get partner ledger.

## GET `/partner-ledger/:partnerId`

Get a partner's ledger.

Example:

```text
GET {{baseUrl}}/api/v1/partner-ledger/{{partnerId}}
```

## POST `/partner-ledger/settlement`

Record partner settlement to Gilbrice.

### Body

```json
{
  "partnerId": "{{partnerId}}",
  "amount": 25000,
  "description": "Partner settlement payment"
}
```

---

# 11. Notification APIs

## POST `/notifications`

Create/send notification.

### Body

```json
{
  "shipmentId": "{{shipmentId}}",
  "channel": "SMS",
  "recipient": "01755555555",
  "message": "Your shipment ABC-260811-00001 has arrived."
}
```

Possible channels:

```text
EMAIL
SMS
WHATSAPP
```

## GET `/notifications`

Get notifications.

## GET `/notifications/:id`

Get notification.

---

# 12. Public Tracking API

This endpoint is intended for customer/public tracking and normally should NOT require dashboard authentication.

## GET `/tracking/:trackingNumber`

Example:

```text
GET {{baseUrl}}/api/v1/tracking/ABC-260811-00001
```

Expected information:

```json
{
  "trackingNumber": "ABC-260811-00001",
  "origin": "Dhaka",
  "destination": "London",
  "status": "ARRIVED",
  "statusHistory": [
    {
      "status": "BOOKED",
      "createdAt": "2026-08-11T10:00:00.000Z"
    },
    {
      "status": "RECEIVED",
      "createdAt": "2026-08-11T12:00:00.000Z"
    },
    {
      "status": "WEIGHED",
      "createdAt": "2026-08-11T13:00:00.000Z"
    },
    {
      "status": "DEPARTED",
      "createdAt": "2026-08-15T10:00:00.000Z"
    },
    {
      "status": "ARRIVED",
      "createdAt": "2026-08-17T15:00:00.000Z"
    }
  ]
}
```

---

# 13. Recommended Postman Folder Structure

```text
Gilbrice Logistics
│
├── Auth
│   ├── Login - Gilbrice Staff
│   ├── Login - Partner Employee
│   └── Refresh Token
│
├── Partners
│   ├── Create Partner
│   ├── Get Partners
│   ├── Get Partner
│   └── Update Partner
│
├── Partner Employees
│   ├── Create Employee
│   ├── Get Employees
│   ├── Get Employee
│   └── Update Employee
│
├── Customers
│   ├── Create Customer
│   ├── Get Customers
│   ├── Get Customer
│   └── Update Customer
│
├── Partner Rates
│   ├── Create Rate
│   ├── Get Rates
│   ├── Get Rate
│   └── Update Rate
│
├── Shipments
│   ├── Create Shipment
│   ├── Get Shipments
│   ├── Get Shipment
│   ├── Update Shipment
│   └── Change Status
│
├── Packages
│   ├── Create Package
│   ├── Get Packages
│   ├── Get Package
│   └── Update Package
│
├── Package Scan
│   ├── Scan Package
│   ├── Get Package By Code
│   ├── Get Package Scan History
│   ├── Get Shipment Packages
│   └── Get Shipment Package Summary
│
├── Payments
│   ├── Create Payment
│   ├── Get Payments
│   ├── Get Payment
│   └── Void Payment
│
├── Manifests
│   ├── Create Manifest
│   ├── Get Manifests
│   ├── Get Manifest
│   ├── Add Package
│   ├── Remove Package
│   ├── Finalize Manifest
│   ├── Depart Manifest
│   └── Arrive Manifest
│
├── Partner Ledger
│   ├── Get Ledger
│   └── Settlement
│
├── Notifications
│   ├── Create Notification
│   └── Get Notifications
│
└── Public Tracking
    └── Track Shipment
```

---

# 14. Shipment Status Flow

```text
BOOKED
   ↓
RECEIVED
   ↓
WEIGHED
   ↓
MANIFESTED
   ↓
LOADED
   ↓
DEPARTED
   ↓
ARRIVED
   ↓
READY_FOR_PICKUP
   ↓
DELIVERED
```

Cancellation is handled according to the transition rules in the shipment service.

---

# 15. Package Status Flow

Packages use the same `ShipmentStatus` enum:

```text
BOOKED
   ↓
RECEIVED
   ↓
WEIGHED
   ↓
MANIFESTED
   ↓
LOADED
   ↓
DEPARTED
   ↓
ARRIVED
   ↓
READY_FOR_PICKUP
   ↓
DELIVERED
```

Every package scan creates a `PackageScanEvent`.

The scan event stores:

```text
packageId
status
scannedById
gilbriceStaffId
location
notes
scannedAt
```

The current Prisma schema supports both:

```text
PartnerEmployee
GilbriceStaff
```

as scan actors.

---

# 16. Important Multi-Tenant Rule

For a `PARTNER_EMPLOYEE`:

```ts
targetPartnerId = user.partnerId;
```

The client should NOT be allowed to switch the employee to another partner by sending another `partnerId`.

For `GILBRICE_STAFF`:

```ts
targetPartnerId = requested partnerId;
```

when the endpoint requires a partner scope.

Every package/shipment/customer query must verify that the resource belongs to the selected partner.

This prevents cross-partner data access.

---

# 17. Suggested Postman Environment

```json
{
  "baseUrl": "http://localhost:5000",
  "accessToken": "",
  "partnerId": "",
  "customerId": "",
  "shipmentId": "",
  "packageId": "",
  "packageCode": "",
  "manifestId": ""
}
```

Use:

```text
{{baseUrl}}
{{accessToken}}
{{partnerId}}
{{customerId}}
{{shipmentId}}
{{packageId}}
{{packageCode}}
{{manifestId}}
```

throughout the collection.

---

# 18. Recommended Testing Order

Run the APIs in this order when testing the complete workflow:

1. Login
2. Create Partner
3. Create Partner Employee
4. Create Customer
5. Create Partner Rate
6. Create Shipment
7. Create Package
8. Scan Package → `RECEIVED`
9. Scan Package → `WEIGHED`
10. Create Manifest
11. Add Package to Manifest
12. Finalize Manifest
13. Change Shipment → `MANIFESTED`
14. Change Shipment → `LOADED`
15. Change Shipment → `DEPARTED`
16. Scan/Update Package → `DEPARTED`
17. Change Shipment → `ARRIVED`
18. Scan/Update Package → `ARRIVED`
19. Change Shipment → `READY_FOR_PICKUP`
20. Record Customer Payment
21. Change Shipment → `DELIVERED`
22. Scan/Update Package → `DELIVERED`
23. Test Public Tracking

---

# 19. Quick Package Scan Test

### Request

```http
POST {{baseUrl}}/api/v1/package-scan
Authorization: Bearer {{accessToken}}
Content-Type: application/json
```

```json
{
  "packageCode": "{{packageCode}}",
  "status": "RECEIVED",
  "location": "Dhaka Warehouse",
  "notes": "Scanned using warehouse QR scanner"
}
```

### Then

```http
GET {{baseUrl}}/api/v1/package-scan/code/{{packageCode}}
```

### Then

```http
GET {{baseUrl}}/api/v1/package-scan/{{packageId}}/history
```

### Then

```http
GET {{baseUrl}}/api/v1/package-scan/shipment/{{shipmentId}}
```

### Then

```http
GET {{baseUrl}}/api/v1/package-scan/shipment/{{shipmentId}}/summary
```

This sequence verifies the package, scan event, shipment-package relation, and package status summary.

## Manifest

POST /api/v1/manifest
GET /api/v1/manifest
GET /api/v1/manifest/:manifestId
PATCH /api/v1/manifest/:manifestId

POST /api/v1/manifest/:manifestId/packages
DELETE /api/v1/manifest/:manifestId/packages/:packageId

POST /api/v1/manifest/:manifestId/finalize

DELETE /api/v1/manifest/:manifestId

## Payments

POST /api/v1/payments
GET /api/v1/payments
GET /api/v1/payments/:id
GET /api/v1/payments/shipment/:shipmentId
POST /api/v1/payments/:id/void
