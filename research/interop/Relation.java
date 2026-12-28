import java.io.*;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.util.*;
import org.bouncycastle.crypto.AsymmetricCipherKeyPair;
import org.bouncycastle.crypto.generators.MLDSAKeyPairGenerator;
import org.bouncycastle.crypto.hpke.HPKE;
import org.bouncycastle.crypto.params.*;
import org.bouncycastle.crypto.signers.*;

/** Segundo leitor e emissor do perfil v3, escrito a partir de docs/v09/METADADOS.md. Dados sintéticos. */
public class Relation {
    static final int HEAD = 4 + 64 + 3309;
    static final byte[] INFO = utf8("entrelace/3/hpke-xwing-sha256-aes256gcm");
    static final byte[] CONTEXT = utf8("entrelace/3/sign");
    static final HPKE SUITE =
            new HPKE(HPKE.mode_base, HPKE.kem_X_WING, HPKE.kdf_HKDF_SHA256, HPKE.aead_AES_GCM256);

    static byte[] utf8(String s) { return s.getBytes(StandardCharsets.UTF_8); }
    static byte[] raw(String s) { return Base64.getDecoder().decode(s); }
    static String b64(byte[] b) { return Base64.getEncoder().encodeToString(b); }
    static String quote(String s) {
        for (char c : s.toCharArray()) if (c < 32) throw new IllegalArgumentException("controle");
        return '"' + s.replace("\\", "\\\\").replace("\"", "\\\"") + '"';
    }
    static byte[] tuple(String... parts) {
        StringJoiner j = new StringJoiner(",", "[", "]");
        for (String p : parts) j.add(quote(p));
        return utf8(j.toString());
    }
    static String pin(String kem, String verify, String pq) throws Exception {
        return b64(MessageDigest.getInstance("SHA-256")
                .digest(tuple("entrelace/3/party", kem, verify, pq)));
    }
    static byte[] aad(String box) { return utf8("[3," + quote(box) + "]"); }

    static String open(String secret, String kem, String verify, String pq, String[] from,
            String box, String enc, String body) throws Exception {
        var key = SUITE.deserializePrivateKey(raw(secret), raw(kem));
        byte[] plain = SUITE.setupBaseR(raw(enc), key, INFO).open(aad(box), raw(body));
        int length = ByteBuffer.wrap(plain).getInt();
        for (int i = HEAD + length; i < plain.length; i++)
            if (plain[i] != 0) throw new SecurityException("preenchimento");
        String text = new String(plain, HEAD, length, StandardCharsets.UTF_8);
        byte[] data = tuple("entrelace/3/sign", box, pin(kem, verify, pq),
                pin(from[0], from[1], from[2]), enc, text);
        var ed = new Ed25519Signer();
        ed.init(false, new Ed25519PublicKeyParameters(raw(from[1])));
        ed.update(data, 0, data.length);
        var ml = new MLDSASigner();
        ml.init(false, new ParametersWithContext(
                new MLDSAPublicKeyParameters(MLDSAParameters.ml_dsa_65, raw(from[2])), CONTEXT));
        ml.update(data, 0, data.length);
        if (!ed.verifySignature(Arrays.copyOfRange(plain, 4, 68))
                || !ml.verifySignature(Arrays.copyOfRange(plain, 68, HEAD)))
            throw new SecurityException("assinatura");
        return text;
    }

    public static void main(String[] args) throws Exception {
        var in = new BufferedReader(new InputStreamReader(System.in, StandardCharsets.UTF_8));
        var out = new PrintStream(System.out, true, StandardCharsets.UTF_8);
        // Leitura: secret kem verify pq | kem verify pq do emissor | box enc body
        String[] f = in.readLine().split(" ");
        String[] from = {f[4], f[5], f[6]};
        out.println(b64(utf8(open(f[0], f[1], f[2], f[3], from, f[7], f[8], f[9]))));
        // Controle negativo: outra caixa deve ser recusada.
        try {
            open(f[0], f[1], f[2], f[3], from, "A".repeat(43), f[8], f[9]);
            out.println("aceito");
        } catch (Exception e) {
            out.println("recusado");
        }
        // Emissão: identidade nova em Java, destinatário do TypeScript.
        var random = new SecureRandom();
        AsymmetricCipherKeyPair kem = SUITE.generatePrivateKey();
        var ed = new Ed25519PrivateKeyParameters(random);
        var generator = new MLDSAKeyPairGenerator();
        generator.init(new MLDSAKeyGenerationParameters(random, MLDSAParameters.ml_dsa_65));
        var ml = generator.generateKeyPair();
        String kemPublic = b64(SUITE.serializePublicKey(kem.getPublic()));
        String edPublic = b64(ed.generatePublicKey().getEncoded());
        String mlPublic = b64(((MLDSAPublicKeyParameters) ml.getPublic()).getEncoded());
        String text = "{\"id\":\"" + UUID.randomUUID() + "\",\"type\":\"text\",\"text\":\"Emitido em Java · ç\"}";
        var context = SUITE.setupBaseS(SUITE.deserializePublicKey(raw(f[1])), INFO);
        String enc = b64(context.getEncapsulation());
        byte[] data = tuple("entrelace/3/sign", f[7], pin(f[1], f[2], f[3]),
                pin(kemPublic, edPublic, mlPublic), enc, text);
        var signer = new Ed25519Signer();
        signer.init(true, ed);
        signer.update(data, 0, data.length);
        var second = new MLDSASigner();
        second.init(true, new ParametersWithContext(ml.getPrivate(), CONTEXT));
        second.update(data, 0, data.length);
        byte[] value = utf8(text);
        var plain = ByteBuffer.allocate(8192);
        plain.putInt(value.length).put(signer.generateSignature()).put(second.generateSignature()).put(value);
        out.println(String.join(" ", kemPublic, edPublic, mlPublic, enc,
                b64(context.seal(aad(f[7]), plain.array()))));
    }
}
