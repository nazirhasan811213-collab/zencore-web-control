import unittest,json,ssl,http.client
from unittest.mock import patch,Mock,MagicMock
from connector import Api,ConnectionRequestError

def response(body,status=200,will_close=False):
    r=Mock();r.status=status;r.will_close=will_close;r.read.return_value=body;return r

class FastTransportTests(unittest.TestCase):
    def test_same_tls_connection_reused_while_ready(self):
        conn=Mock();conn.getresponse.side_effect=[response(b'{"ok":true,"command":null}'),response(b'{"ok":true}')]
        with patch('connector.urllib.request.getproxies',return_value={}),patch('connector.http.client.HTTPSConnection',return_value=conn) as factory:
            api=Api(fast=True)
            api.request('/api/execution/commands/next?wait=2',token='test')
            api.request('/api/execution/heartbeat',{'mock':True},'test')
            self.assertEqual(factory.call_count,1);self.assertEqual(conn.request.call_count,2)
            self.assertEqual(factory.call_args.kwargs['context'].verify_mode,ssl.CERT_REQUIRED)
            self.assertTrue(factory.call_args.kwargs['context'].check_hostname)
            api.close();conn.close.assert_called_once()
    def test_network_error_no_hidden_replay_and_connection_recreated(self):
        first=Mock();first.getresponse.side_effect=http.client.RemoteDisconnected('closed')
        second=Mock();second.getresponse.return_value=response(b'{"ok":true}')
        with patch('connector.urllib.request.getproxies',return_value={}),patch('connector.http.client.HTTPSConnection',side_effect=[first,second]):
            api=Api(fast=True)
            with self.assertRaises(ConnectionRequestError):api.request('/api/execution/heartbeat',{},'test')
            first.request.assert_called_once();first.close.assert_called_once()
            self.assertIsNone(api._https)
            api.request('/api/execution/heartbeat',{},'test');second.request.assert_called_once()
    def test_no_redirect_credentials_never_forwarded(self):
        c=Mock();c.getresponse.return_value=response(b'{}',302)
        with patch('connector.urllib.request.getproxies',return_value={}),patch('connector.http.client.HTTPSConnection',return_value=c):
            api=Api(fast=True)
            with self.assertRaisesRegex(RuntimeError,'HTTP_302'):api.request('/api/execution/commands/next?wait=2',token='test')
            c.request.assert_called_once();c.close.assert_called_once()
    def test_proxy_falls_back_to_original_transport(self):
        with patch('connector.urllib.request.getproxies',return_value={'https':'http://proxy.local'}),patch('connector.urllib.request.proxy_bypass',return_value=False),patch('connector.http.client.HTTPSConnection') as factory:
            api=Api(fast=True);api.opener=MagicMock();api.opener.open.return_value.__enter__.return_value.read.return_value=b'{"ok":true}'
            api.request('/api/execution/commands/next?wait=2',token='test')
            factory.assert_not_called();api.opener.open.assert_called_once()
