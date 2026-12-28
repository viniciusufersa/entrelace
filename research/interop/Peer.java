import java.io.*;
import java.util.*;
import java.nio.charset.StandardCharsets;
import org.bouncycastle.mls.TreeKEM.LeafNode;
import org.bouncycastle.mls.TreeKEM.LifeTime;
import org.bouncycastle.mls.codec.*;
import org.bouncycastle.mls.crypto.MlsCipherSuite;
import org.bouncycastle.mls.protocol.Group;

public class Peer {
    private static final BufferedReader INPUT = new BufferedReader(new InputStreamReader(System.in));

    private static byte[] read() throws IOException {
        return Base64.getDecoder().decode(INPUT.readLine());
    }

    private static MLSMessage receive() throws IOException {
        return (MLSMessage) MLSInputStream.decode(read(), MLSMessage.class);
    }

    private static void send(MLSMessage frame) throws IOException {
        System.out.println(Base64.getEncoder().encodeToString(MLSOutputStream.encode(frame)));
    }

    private static byte[] bytes(String text) {
        return text.getBytes(StandardCharsets.UTF_8);
    }

    private static void exchange(Group group, long epoch) throws Exception {
        if (group.getEpoch() != epoch ||
            !Arrays.equals(group.unprotect(receive())[1], bytes("ana-" + epoch))) {
            throw new IOException("Unexpected application message");
        }
        send(group.protect(new byte[0], bytes("bia-" + epoch), 0));
    }

    public static void main(String[] args) throws Exception {
        for (int id : new int[]{0xf00d, 0xf017}) {
            try {
                MlsCipherSuite.getSuite((short) id);
                throw new IllegalStateException("Review private suite support");
            } catch (Exception error) {
                if (!"Unkown ciphersuite id".equals(error.getMessage())) throw error;
            }
        }
        var suite = MlsCipherSuite.getSuite((short) 1);
        var hpke = suite.getHPKE();
        var init = hpke.generatePrivateKey();
        var leaf = hpke.generatePrivateKey();
        var signer = suite.generateSignatureKeyPair();
        var signingKey = suite.serializeSignaturePrivateKey(signer.getPrivate());
        long now = java.time.Instant.now().getEpochSecond();
        var interval = java.nio.ByteBuffer.allocate(16).putLong(now - 60).putLong(now + 3600).array();
        var lifetime = new LifeTime(new MLSInputStream(interval));
        var node = new LeafNode(suite, hpke.serializePublicKey(leaf.getPublic()),
            suite.serializeSignaturePublicKey(signer.getPublic()), Credential.forBasic(bytes("bia")),
            new Capabilities(), lifetime, List.of(), signingKey);
        var kp = new KeyPackage(suite, hpke.serializePublicKey(init.getPublic()), node, List.of(), signingKey);
        send(MLSMessage.keyPackage(kp));
        var group = new Group(hpke.serializePrivateKey(init.getPrivate()), leaf, signingKey,
            kp, receive().welcome, null, Map.of(), Map.of());
        exchange(group, 1);
        var update = group.updateProposal(hpke.generatePrivateKey(), new Group.LeafNodeOptions());
        var proposal = group.update(update, new Group.MessageOptions(false, new byte[0], 0));
        group.handle(MLSOutputStream.encode(proposal), null);
        send(proposal);
        exchange(group.handle(read(), null), 2);
    }
}
