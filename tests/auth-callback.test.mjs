import {test} from "node:test";
import assert from "node:assert/strict";
import {callbackCredentials} from "../src/lib/auth-callback.ts";
const parse = suffix => callbackCredentials(new URL("https://example.test/auth/confirm" + suffix));
test("callback accepts default email fragments, custom token links, and PKCE", () => {
 assert.deepEqual(parse("#access_token=synthetic-access&refresh_token=synthetic-refresh"), {kind:"session",session:{access_token:"synthetic-access",refresh_token:"synthetic-refresh"}});
 for (const type of ["invite","magiclink","email"]) assert.equal(parse("?token_hash=synthetic&type="+type).kind,"token");
 assert.deepEqual(parse("?code=synthetic-code"),{kind:"code",code:"synthetic-code"});
});
test("callback rejects incomplete and error links without echoing URL data",()=>{
 for(const suffix of ["", "#access_token=secret", "?token_hash=secret&type=admin", "#error=access_denied&error_description=secret"]){
  const result=parse(suffix);assert.equal(result.kind,"invalid");assert.ok(!result.message.includes("secret"));
 }
});

test("expired-link errors identify Supabase without blaming the email provider", () => {
 const expired=parse("#error=access_denied&error_code=otp_expired&error_description=secret");
 assert.match(expired.message,/expired or was already used/);
 assert.doesNotMatch(expired.message,/email provider|secret/);
 const other=parse("?error=access_denied");assert.match(other.message,/Supabase could not verify/);
});
