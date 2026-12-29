-------------------------- MODULE OutboxExample --------------------------
EXTENDS Outbox
\* Invariante propositalmente falsa para obter um traço didático real do TLC.
NoPublish == phase # "sent"
=============================================================================
