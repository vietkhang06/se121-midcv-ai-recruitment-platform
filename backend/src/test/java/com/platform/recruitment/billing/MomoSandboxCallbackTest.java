package com.platform.recruitment.billing;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.platform.recruitment.common.CustomException;
import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;

import static org.junit.jupiter.api.Assertions.*;

class MomoSandboxCallbackTest {
    private static final String ORDER = "00000000-0000-4000-a000-000000000001";
    private final MomoSandbox sandbox = new MomoSandbox(new MockEnvironment(), true, "TESTPARTNER",
            "test-access", "test-secret", "https://test.example.org", "http://localhost:3000");

    @Test
    void verifiesSignedPaymentAndRejectsModifiedAmount() {
        ObjectNode ipn = signedResult(0);
        var result = sandbox.authenticatedIpn(ipn);
        assertTrue(result.paid());
        assertEquals(49_000, result.amount());
        assertEquals(123456789L, result.transId());

        ipn.put("amount", 1);
        assertThrows(CustomException.class, () -> sandbox.authenticatedIpn(ipn));
    }

    @Test
    void authorizationAndPendingDoNotCountAsPayment() {
        for (int code : new int[]{9000, 1000}) {
            var result = sandbox.authenticatedIpn(signedResult(code));
            assertFalse(result.paid());
            assertFalse(result.failed());
        }
        assertTrue(sandbox.authenticatedIpn(signedResult(1005)).failed());
    }

    @Test
    void productionDisablesSandbox() {
        var disabled = new MomoSandbox(new MockEnvironment().withProperty("spring.profiles.active", "prod"),
                true, "TESTPARTNER", "test-access", "test-secret", "https://test.example.org", "http://localhost:3000");
        assertFalse(disabled.available());
        assertThrows(CustomException.class, () -> disabled.authenticatedIpn(signedResult(0)));
    }

    @Test
    void rejectsAnIpnOriginOnLoopbackOrALocalDomain() {
        for (String origin : new String[]{"https://localhost", "https://127.0.0.1", "https://momo.internal"}) {
            var local = new MomoSandbox(new MockEnvironment(), true, "TESTPARTNER", "test-access",
                    "test-secret", origin, "http://localhost:3000");
            assertEquals(MomoSandbox.Availability.IPN_ORIGIN_INVALID, local.availability());
        }
    }

    private static ObjectNode signedResult(int code) {
        var body = new ObjectMapper().createObjectNode()
                .put("orderType", "momo_wallet")
                .put("amount", 49_000)
                .put("partnerCode", "TESTPARTNER")
                .put("orderId", ORDER)
                .put("extraData", "")
                .put("transId", 123456789L)
                .put("responseTime", 1721720663942L)
                .put("resultCode", code)
                .put("message", "Test callback")
                .put("payType", "qr")
                .put("requestId", ORDER)
                .put("orderInfo", "MidCV Ung vien Pro");
        String canonical = "accessKey=test-access&amount=49000&extraData=&message=Test callback"
                + "&orderId=" + ORDER + "&orderInfo=MidCV Ung vien Pro&orderType=momo_wallet"
                + "&partnerCode=TESTPARTNER&payType=qr&requestId=" + ORDER
                + "&responseTime=1721720663942&resultCode=" + code + "&transId=123456789";
        return body.put("signature", MomoSandbox.sign("test-secret", canonical));
    }
}
